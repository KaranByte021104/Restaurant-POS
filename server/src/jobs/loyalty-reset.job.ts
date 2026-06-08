import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";

const QUEUE = "loyalty-reset";
const JOB_NAME = "reset-loyalty-points";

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

export async function enqueueLoyaltyResetJob(app: FastifyInstance, merchantId: string) {
  const q = await ensureQueue(app);
  const job = await q.add(
    JOB_NAME,
    { merchantId },
    {
      jobId: `reset-loyalty-${merchantId}-${Date.now()}`,
      removeOnComplete: { count: 10 },
      removeOnFail: { count: 50 },
    },
  );
  return job.id;
}

export async function startLoyaltyResetWorker(app: FastifyInstance): Promise<void> {
  try {
    await ensureQueue(app);
    if (!worker) {
      const workerConn = queueConn!.duplicate({ maxRetriesPerRequest: null });
      worker = new Worker(
        QUEUE,
        async (job) => {
          if (job.name !== JOB_NAME) return;
          const merchantId = String((job.data as { merchantId?: string })?.merchantId ?? "");
          if (!merchantId) return;

          await app.prisma.$transaction(async (tx) => {
            await tx.loyaltyTransaction.deleteMany({
              where: { customer: { merchantId } },
            });
            await tx.customer.updateMany({
              where: { merchantId },
              data: {
                loyaltyPoints: 0,
                loyaltyTier: "Bronze",
                totalSpend: 0,
                totalOrders: 0,
              },
            });
          });
        },
        { connection: workerConn },
      );
      worker.on("failed", (job, err: Error) => {
        app.log.error(
          { err, queue: QUEUE, jobId: job?.id, jobName: job?.name },
          "Loyalty reset job failed",
        );
      });
      app.log.info("Loyalty reset BullMQ worker registered");
    }
  } catch (err) {
    app.log.warn({ err }, "Loyalty reset worker could not start");
  }
}

export async function stopLoyaltyResetWorker(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConn?.disconnect();
  worker = null;
  queue = null;
  queueConn = null;
}
