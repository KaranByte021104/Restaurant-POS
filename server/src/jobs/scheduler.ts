import type { Queue } from "bullmq";

/** Shared helper for BullMQ repeatable jobs keyed per outlet (Sprint 14). */
export async function removeOutletRepeatableJob(
  queue: Queue,
  jobName: string,
  jobId: string,
): Promise<void> {
  const repeatables = await queue.getRepeatableJobs();
  for (const j of repeatables) {
    if (j.name === jobName && j.id === jobId) {
      await queue.removeRepeatableByKey(j.key);
    }
  }
}

export async function upsertOutletRepeatableJob(
  queue: Queue,
  opts: {
    jobName: string;
    jobId: string;
    data: Record<string, unknown>;
    cronPattern: string;
    timezone: string;
  },
): Promise<void> {
  await removeOutletRepeatableJob(queue, opts.jobName, opts.jobId);
  await queue.add(opts.jobName, opts.data, {
    repeat: { pattern: opts.cronPattern, tz: opts.timezone },
    jobId: opts.jobId,
    removeOnComplete: { count: 50 },
  });
}

/** Merchant-scoped repeatable job (Sprint 16 — owner morning briefing). */
export async function removeMerchantRepeatableJob(
  queue: Queue,
  jobName: string,
  jobId: string,
): Promise<void> {
  const repeatables = await queue.getRepeatableJobs();
  for (const j of repeatables) {
    if (j.name === jobName && j.id === jobId) {
      await queue.removeRepeatableByKey(j.key);
    }
  }
}

export async function upsertMerchantRepeatableJob(
  queue: Queue,
  opts: {
    jobName: string;
    jobId: string;
    data: Record<string, unknown>;
    cronPattern: string;
    timezone: string;
  },
): Promise<void> {
  await removeMerchantRepeatableJob(queue, opts.jobName, opts.jobId);
  await queue.add(opts.jobName, opts.data, {
    repeat: { pattern: opts.cronPattern, tz: opts.timezone },
    jobId: opts.jobId,
    removeOnComplete: { count: 50 },
  });
}
