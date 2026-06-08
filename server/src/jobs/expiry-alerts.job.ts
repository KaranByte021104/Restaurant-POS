import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";
import { emitInventoryAlertToManagers } from "../services/inventory-socket.service";

const QUEUE = "inventory-expiry-alerts";
const JOB_NAME = "expiry-scan";
const dedupKey = (outletId: string, localDate: string) => `expiry_alert_sent:${outletId}:${localDate}`;

type RedisClient = InstanceType<typeof Redis>;

let worker: Worker | null = null;
let queue: Queue | null = null;
let queueConnection: RedisClient | null = null;

function outletLocalCalendarDate(timezone: string, at = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

export async function runExpiryAlertsForOutlet(app: FastifyInstance, outletId: string): Promise<void> {
  const outlet = await app.prisma.outlet.findFirst({
    where: { id: outletId, isActive: true },
    select: { id: true, timezone: true },
  });
  if (!outlet) return;

  const localDate = outletLocalCalendarDate(outlet.timezone);
  const guard = dedupKey(outletId, localDate);
  const existing = await app.redis.get(guard);
  if (existing) return;

  const now = new Date();
  const batches = await app.prisma.inventoryBatch.findMany({
    where: {
      outletId,
      isActive: true,
      quantityRemaining: { gt: 0 },
      expiryDate: { not: null },
    },
    include: { inventoryItem: true },
  });

  const expiryWarnings: typeof batches = [];
  const expiredInStock: typeof batches = [];

  for (const b of batches) {
    if (!b.expiryDate || !b.inventoryItem.trackExpiry) continue;
    const exp = b.expiryDate.getTime();
    if (exp < now.getTime()) {
      expiredInStock.push(b);
      continue;
    }
    const daysUntil = (exp - now.getTime()) / 86_400_000;
    if (daysUntil >= 0 && daysUntil <= b.inventoryItem.expiryAlertDays) {
      expiryWarnings.push(b);
    }
  }

  for (const b of expiryWarnings) {
    await emitInventoryAlertToManagers(app, outletId, {
      type: "expiry_warning",
      inventoryItemId: b.inventoryItemId,
      name: b.inventoryItem.name,
      expiryDate: b.expiryDate!.toISOString(),
      quantityRemaining: Number(b.quantityRemaining),
    });
  }

  for (const b of expiredInStock) {
    await emitInventoryAlertToManagers(app, outletId, {
      type: "expired_stock_in_inventory",
      inventoryItemId: b.inventoryItemId,
      name: b.inventoryItem.name,
      expiryDate: b.expiryDate!.toISOString(),
      quantityRemaining: Number(b.quantityRemaining),
    });
  }

  await app.redis.set(guard, "1", "EX", 25 * 3600);
}

async function removeOutletRepeatable(q: Queue, outletId: string): Promise<void> {
  const repeatables = await q.getRepeatableJobs();
  for (const j of repeatables) {
    if (j.name === JOB_NAME && j.id === `expiry-${outletId}`) {
      await q.removeRepeatableByKey(j.key);
    }
  }
}

/** Register or replace the daily 7:00 outlet-local cron for one outlet. */
export async function syncExpiryAlertScheduleForOutlet(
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
    await removeOutletRepeatable(queue, outletId);
    await queue.add(
      JOB_NAME,
      { outletId },
      {
        repeat: { pattern: "0 7 * * *", tz: timezone },
        jobId: `expiry-${outletId}`,
        removeOnComplete: { count: 50 },
      },
    );
  } catch (err) {
    app.log.warn({ err, outletId }, "Could not sync expiry alert schedule for outlet");
  }
}

export async function startExpiryAlertScheduler(app: FastifyInstance): Promise<void> {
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
      await removeOutletRepeatable(queue, o.id);
      await queue.add(
        JOB_NAME,
        { outletId: o.id },
        {
          repeat: { pattern: "0 7 * * *", tz: o.timezone },
          jobId: `expiry-${o.id}`,
          removeOnComplete: { count: 50 },
        },
      );
    }

    const workerConn = queueConnection.duplicate({ maxRetriesPerRequest: null }) as RedisClient;
    worker = new Worker(
      QUEUE,
      async (job) => {
        const outletId = (job.data as { outletId?: string }).outletId;
        if (!outletId) return;
        await runExpiryAlertsForOutlet(app, outletId);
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
        "Expiry alert worker job failed",
      );
    });
    app.log.info("Inventory expiry BullMQ worker registered (daily 7:00 per-outlet TZ)");
  } catch (err) {
    app.log.warn({ err }, "Expiry alert scheduler could not start (Redis/BullMQ)");
  }
}

export async function stopExpiryAlertScheduler(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConnection?.disconnect();
  worker = null;
  queue = null;
  queueConnection = null;
}
