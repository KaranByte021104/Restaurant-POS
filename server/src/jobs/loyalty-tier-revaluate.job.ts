import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import { evaluateTierUpgrade } from "../services/loyalty.service.js";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";

const QUEUE = "loyalty-tier-revaluate";
const JOB_REEVALUATE = "re-evaluate-customer-tiers";
const BATCH_SIZE = 100;

type RedisConn = FastifyInstance["redis"];

let queueConn: RedisConn | null = null;
let queue: Queue | null = null;
let worker: Worker | null = null;

async function ensureQueue(app: FastifyInstance): Promise<Queue> {
  if (!queueConn) {
    queueConn = app.redis.duplicate({ maxRetriesPerRequest: null });
  }
  if (!queue) {
    queue = new Queue(QUEUE, {
      connection: queueConn,
      defaultJobOptions: bullmqDefaultJobOptions,
    });
  }
  return queue;
}

export async function enqueueLoyaltyTierReevaluation(app: FastifyInstance, merchantId: string) {
  const q = await ensureQueue(app);
  const job = await q.add(
    JOB_REEVALUATE,
    { merchantId },
    {
      removeOnComplete: { count: 50 },
      removeOnFail: { count: 200 },
    },
  );
  return job.id;
}

export async function startLoyaltyTierReevaluationWorker(app: FastifyInstance): Promise<void> {
  try {
    await ensureQueue(app);
    if (!worker) {
      const workerConn = queueConn!.duplicate({ maxRetriesPerRequest: null });
      worker = new Worker(
        QUEUE,
        async (job) => {
          if (job.name !== JOB_REEVALUATE) return;
          const merchantId = String((job.data as { merchantId?: string })?.merchantId ?? "");
          if (!merchantId) return;

          let cursorId: string | null = null;
          // Cursor-based pagination in batches of 100 avoids loading all customers in memory.
          for (;;) {
            const rows: { id: string }[] = await app.prisma.customer.findMany({
              where: { merchantId, isActive: true },
              orderBy: { id: "asc" },
              take: BATCH_SIZE,
              ...(cursorId
                ? {
                    cursor: { id: cursorId },
                    skip: 1,
                  }
                : {}),
              select: { id: true },
            });
            if (rows.length === 0) break;
            for (const row of rows) {
              await evaluateTierUpgrade(app, row.id);
            }
            cursorId = rows[rows.length - 1]!.id;
            if (rows.length < BATCH_SIZE) break;
          }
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
          "Loyalty tier re-evaluation job failed",
        );
      });
      app.log.info("Loyalty tier re-evaluation BullMQ worker registered");
    }
  } catch (err) {
    app.log.warn({ err }, "Loyalty tier re-evaluation worker could not start");
  }
}

export async function stopLoyaltyTierReevaluationWorker(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConn?.disconnect();
  worker = null;
  queue = null;
  queueConn = null;
}
