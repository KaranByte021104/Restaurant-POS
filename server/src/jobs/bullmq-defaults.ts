import type { DefaultJobOptions } from "bullmq";

export const bullmqDefaultJobOptions: DefaultJobOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000 },
};
