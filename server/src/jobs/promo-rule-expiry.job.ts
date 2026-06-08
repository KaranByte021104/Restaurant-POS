import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { formatInTimeZone } from "date-fns-tz";
import { writeAuditLog } from "../services/audit.service";
import { invalidatePromoRulesCache } from "../services/promo-rules.service";
import { upsertOutletRepeatableJob } from "./scheduler.js";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";

const QUEUE = "promo-rule-expiry";
const JOB_NAME = "promo-rule-expire";

type RedisClient = InstanceType<typeof Redis>;

let worker: Worker | null = null;
let queue: Queue | null = null;
let queueConnection: RedisClient | null = null;

export async function runPromoRuleExpiryForOutlet(app: FastifyInstance, outletId: string): Promise<void> {
  const outlet = await app.prisma.outlet.findFirst({
    where: { id: outletId, isActive: true },
    select: { id: true, timezone: true, merchantId: true },
  });
  if (!outlet) return;

  const tz = outlet.timezone;
  const now = new Date();
  const todayStr = formatInTimeZone(now, tz, "yyyy-MM-dd");

  const rules = await app.prisma.promoRule.findMany({
    where: { outletId, status: "active", effectiveUntil: { not: null } },
  });

  for (const r of rules) {
    if (!r.effectiveUntil) continue;
    const untilStr = formatInTimeZone(r.effectiveUntil, tz, "yyyy-MM-dd");
    if (untilStr >= todayStr) continue;

    await app.prisma.promoRule.update({
      where: { id: r.id },
      data: { status: "inactive" },
    });

    await writeAuditLog(app, {
      merchantId: outlet.merchantId,
      actorId: null,
      module: "settings",
      action: "promo_rule_auto_expired",
      entityId: r.id,
      metadata: {
        outletId,
        name: r.name,
        effectiveUntil: r.effectiveUntil.toISOString(),
      },
    });
  }

  await invalidatePromoRulesCache(app, outletId);
}

export async function syncPromoRuleExpiryScheduleForOutlet(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
): Promise<void> {
  try {
    if (!queue) {
      queueConnection = app.redis.duplicate({ maxRetriesPerRequest: null }) as RedisClient;
      queue = new Queue(QUEUE, {
        connection: queueConnection,
        defaultJobOptions: bullmqDefaultJobOptions,
      });
    }
    await upsertOutletRepeatableJob(queue, {
      jobName: JOB_NAME,
      jobId: `promo-expiry-${outletId}`,
      data: { outletId },
      cronPattern: "0 0 * * *",
      timezone,
    });
  } catch (err) {
    app.log.warn({ err, outletId }, "Could not sync promo rule expiry schedule for outlet");
  }
}

export async function startPromoRuleExpiryScheduler(app: FastifyInstance): Promise<void> {
  try {
    queueConnection = app.redis.duplicate({ maxRetriesPerRequest: null }) as RedisClient;
    queue = new Queue(QUEUE, {
      connection: queueConnection,
      defaultJobOptions: bullmqDefaultJobOptions,
    });

    const outlets = await app.prisma.outlet.findMany({
      where: { isActive: true },
      select: { id: true, timezone: true },
    });
    for (const o of outlets) {
      await upsertOutletRepeatableJob(queue, {
        jobName: JOB_NAME,
        jobId: `promo-expiry-${o.id}`,
        data: { outletId: o.id },
        cronPattern: "0 0 * * *",
        timezone: o.timezone,
      });
    }

    const workerConn = queueConnection.duplicate({ maxRetriesPerRequest: null }) as RedisClient;
    worker = new Worker(
      QUEUE,
      async (job) => {
        const outletId = (job.data as { outletId?: string }).outletId;
        if (!outletId) return;
        await runPromoRuleExpiryForOutlet(app, outletId);
      },
      { connection: workerConn },
    );
    worker.on("failed", (job, err: Error) => {
      app.log.error(
        {
          err,
          queue: QUEUE,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
        },
        "Promo rule expiry worker job failed",
      );
    });
    app.log.info("Promo rule expiry BullMQ worker registered (daily midnight per-outlet TZ)");
  } catch (err) {
    app.log.warn({ err }, "Promo rule expiry scheduler could not start (Redis/BullMQ)");
  }
}

export async function stopPromoRuleExpiryScheduler(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConnection?.disconnect();
  worker = null;
  queue = null;
  queueConnection = null;
}
