import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import { runKdsSlaScan } from "../services/kitchen.service";
import type Redis from "ioredis";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";

const QUEUE = "kds-sla";

let worker: Worker | null = null;
let queue: Queue | null = null;
let queueConnection: Redis | null = null;

export async function startKdsSlaScheduler(app: FastifyInstance): Promise<void> {
  try {
    queueConnection = app.redis.duplicate({ maxRetriesPerRequest: null });
    queue = new Queue(QUEUE, {
      connection: queueConnection,
      defaultJobOptions: bullmqDefaultJobOptions,
    });
    await queue.add(
      "scan",
      {},
      {
        repeat: { every: 60_000 },
        jobId: "kds-sla-repeat",
        removeOnComplete: { count: 10 },
      },
    );
    worker = new Worker(
      QUEUE,
      async () => {
        await runKdsSlaScan(app);
      },
      { connection: queueConnection.duplicate() },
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
        "KDS SLA worker job failed",
      );
    });
    app.log.info("KDS SLA BullMQ worker registered (60s interval)");
  } catch (err) {
    app.log.warn({ err }, "KDS SLA scheduler could not start (Redis/BullMQ)");
  }
}

export async function stopKdsSlaScheduler(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConnection?.disconnect();
  worker = null;
  queue = null;
  queueConnection = null;
}
