import "./print-boot.js";
import { buildApp } from "./app.js";
import { config } from "./config.js";
import { createRootLogger } from "./utils/logger.js";
import { startExpiryAlertScheduler, stopExpiryAlertScheduler } from "./jobs/expiry-alerts.job.js";
import {
  startPromoRuleExpiryScheduler,
  stopPromoRuleExpiryScheduler,
} from "./jobs/promo-rule-expiry.job.js";
import { startKdsSlaScheduler, stopKdsSlaScheduler } from "./jobs/kds-sla.job.js";
import {
  startOwnerMorningBriefingScheduler,
  stopOwnerMorningBriefingScheduler,
} from "./jobs/owner-morning-briefing.job.js";
import { startShiftReportPdfWorker, stopShiftReportPdfWorker } from "./jobs/shift-report-pdf.job.js";
import { startReservationReminderWorker, stopReservationReminderWorker } from "./jobs/reservation-reminder.job.js";
import {
  startLoyaltyTierReevaluationWorker,
  stopLoyaltyTierReevaluationWorker,
} from "./jobs/loyalty-tier-revaluate.job.js";
import {
  startLoyaltyResetWorker,
  stopLoyaltyResetWorker,
} from "./jobs/loyalty-reset.job.js";
import { ChromiumManager } from "./utils/chromiumManager.js";
import {
  startOwnerDashboardCacheSubscriber,
  stopOwnerDashboardCacheSubscriber,
} from "./services/owner-dashboard-cache.service.js";
import { setupSocket } from "./plugins/socket.js";
import { listenWithDevPortReset } from "./dev/listen-with-dev-port-reset.js";
import { cleanupOrphanedReservedTables } from "./services/table.service.js";


const rootLog = createRootLogger();

process.on("unhandledRejection", (reason) => {
  rootLog.error({ reason }, "Unhandled promise rejection");
});

const app = buildApp();

async function stopJobsAndClose(): Promise<void> {
  await stopKdsSlaScheduler();
  await stopExpiryAlertScheduler();
  await stopPromoRuleExpiryScheduler();
  await stopOwnerMorningBriefingScheduler();
  await stopShiftReportPdfWorker();
  await stopReservationReminderWorker();
  await stopLoyaltyTierReevaluationWorker();
  await stopLoyaltyResetWorker();
  await ChromiumManager.shutdown();
  await stopOwnerDashboardCacheSubscriber();
  await app.close();
}

async function shutdown(signal: string, exitCode = 0) {
  app.log.info({ signal }, "Shutting down...");
  try {
    await stopJobsAndClose();
  } catch (err) {
    app.log.error({ err }, "Error during shutdown");
  }
  process.exit(exitCode);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT", 0);
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM", 0);
});

process.on("uncaughtException", (error) => {
  rootLog.fatal({ err: error }, "Uncaught exception — shutting down gracefully");
  void shutdown("uncaughtException", 1);
});

async function start() {
  await app.ready();
  setupSocket(app.server, app);
  await listenWithDevPortReset(app);
  app.log.info(
    { port: config.PORT },
    "Server listening — if Postgres/Redis are down, run `docker compose up -d` from the repo root",
  );

  await startKdsSlaScheduler(app);
  await startExpiryAlertScheduler(app);
  await startPromoRuleExpiryScheduler(app);
  startOwnerDashboardCacheSubscriber(app);
  await startOwnerMorningBriefingScheduler(app);
  await startShiftReportPdfWorker(app);
  await startReservationReminderWorker(app);
  await startLoyaltyTierReevaluationWorker(app);
  await startLoyaltyResetWorker(app);

  // Sprint 23 — Periodic cleanup for stuck table statuses
  void cleanupOrphanedReservedTables(app);
  setInterval(() => {
    void cleanupOrphanedReservedTables(app);
  }, 1000 * 60 * 5); // 5 minutes
}

void start().catch((err: unknown) => {
  const e = err instanceof Error ? err : new Error(String(err));
  rootLog.error({ err: e.message, stack: e.stack }, "[api] Failed to start");
  process.exit(1);
});
