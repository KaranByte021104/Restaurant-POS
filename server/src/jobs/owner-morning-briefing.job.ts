import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import nodemailer from "nodemailer";
import { PaymentStatus as PS } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";
import { config, isSmtpConfigured } from "../config.js";
import { upsertMerchantRepeatableJob } from "./scheduler.js";
import { utcBoundsForYesterdayInTimezone } from "../utils/outletTimezone.js";
import { activeInventoryAlertCountForOutlets } from "../services/owner-dashboard.service.js";
import { renderMorningBriefingPdfHtml } from "../templates/morningBriefingPdf.html.js";
import { generatePdfFromHtml } from "../utils/pdfGenerator.js";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";

const QUEUE = "owner-morning-briefing";
const JOB_NAME = "owner-morning-briefing";

type RedisConn = FastifyInstance["redis"];

let worker: Worker | null = null;
let queue: Queue | null = null;
let queueConnection: RedisConn | null = null;

function overlapMs(openedAt: Date, closedAt: Date | null, winStart: Date, winEnd: Date): number {
  const end = closedAt ?? new Date();
  const s = Math.max(openedAt.getTime(), winStart.getTime());
  const e = Math.min(end.getTime(), winEnd.getTime());
  return Math.max(0, e - s);
}

function formatDuration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

async function primaryOutletTimezone(app: FastifyInstance, merchantId: string): Promise<string> {
  const first = await app.prisma.outlet.findFirst({
    where: { merchantId, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { timezone: true },
  });
  return first?.timezone ?? "UTC";
}

export async function runOwnerMorningBriefingForMerchant(
  app: FastifyInstance,
  merchantId: string,
): Promise<void> {
  const merchant = await app.prisma.merchant.findFirst({
    where: { id: merchantId, isActive: true },
    select: {
      id: true,
      email: true,
      tradeName: true,
      legalName: true,
    },
  });
  if (!merchant) return;

  const outlets = await app.prisma.outlet.findMany({
    where: { merchantId, isActive: true },
    select: { id: true },
  });
  if (outlets.length === 0) return;

  const primaryTz = await primaryOutletTimezone(app, merchantId);
  const now = new Date();
  const { start: dayStart, end: dayEnd } = utcBoundsForYesterdayInTimezone(primaryTz, now);
  const summaryDateStr = formatInTimeZone(dayStart, primaryTz, "yyyy-MM-dd");

  const dedupeKey = `briefing_sent:${merchantId}:${summaryDateStr}`;
  const already = await app.redis.get(dedupeKey);
  if (already) return;

  const salesAgg = await app.prisma.order.aggregate({
    where: {
      status: "completed",
      isActive: true,
      createdAt: { gte: dayStart, lte: dayEnd },
      outlet: { merchantId, isActive: true },
    },
    _sum: { grandTotal: true },
    _count: true,
  });

  const tipsAgg = await app.prisma.payment.aggregate({
    where: {
      isTip: true,
      status: { in: [PS.paid, PS.completed] },
      paidAt: { gte: dayStart, lte: dayEnd },
      order: { outlet: { merchantId, isActive: true } },
    },
    _sum: { amount: true },
  });

  const expenseAgg = await app.prisma.pettyCash.aggregate({
    where: {
      isActive: true,
      recordedAt: { gte: dayStart, lte: dayEnd },
      outlet: { merchantId, isActive: true },
    },
    _sum: { amount: true },
  });

  const outletIds = outlets.map((o) => o.id);
  const alertCount = await activeInventoryAlertCountForOutlets(app, outletIds);

  const topRows = await app.prisma.orderItem.groupBy({
    by: ["menuItemId"],
    where: {
      isActive: true,
      order: {
        status: "completed",
        isActive: true,
        createdAt: { gte: dayStart, lte: dayEnd },
        outlet: { merchantId, isActive: true },
      },
    },
    _sum: { quantity: true },
  });
  topRows.sort((a, b) => (b._sum.quantity ?? 0) - (a._sum.quantity ?? 0));
  const topThree = topRows.slice(0, 3);
  const topLines: string[] = [];
  for (const row of topThree) {
    const item = await app.prisma.menuItem.findFirst({
      where: { id: row.menuItemId },
      select: { name: true },
    });
    topLines.push(`- ${item?.name ?? "Item"} — ${row._sum.quantity ?? 0} sold`);
  }
  if (topLines.length === 0) topLines.push("- (no item sales recorded)");

  const shifts = await app.prisma.shift.findMany({
    where: {
      isActive: true,
      outlet: { merchantId, isActive: true },
      openedAt: { lte: dayEnd },
      OR: [{ closedAt: null }, { closedAt: { gte: dayStart } }],
    },
    include: { register: true, outlet: true },
    orderBy: { openedAt: "asc" },
  });

  const shiftLines: string[] = [];
  for (const sh of shifts) {
    const ms = overlapMs(sh.openedAt, sh.closedAt, dayStart, dayEnd);
    if (ms <= 0) continue;
    shiftLines.push(
      `- ${sh.outlet.name} / ${sh.register.name}: open ~ ${formatDuration(ms)} (overlap with yesterday)`,
    );
  }
  if (shiftLines.length === 0) shiftLines.push("- No register overlap recorded for yesterday.");

  const businessName = merchant.tradeName?.trim() || merchant.legalName;
  const subject = `Your Daily Summary — ${summaryDateStr} — ${businessName}`;

  const body = [
    `Good morning — here is your summary for ${summaryDateStr} (${primaryTz}).`,
    "",
    "SALES",
    `- Total sales: ₹${Number(salesAgg._sum.grandTotal ?? 0).toFixed(2)}`,
    `- Orders completed: ${salesAgg._count}`,
    "",
    "TIPS",
    `- Total tips collected: ₹${Number(tipsAgg._sum.amount ?? 0).toFixed(2)}`,
    "",
    "TOP ITEMS (YESTERDAY)",
    ...topLines,
    "",
    "EXPENSES (PETTY CASH)",
    `- Total: ₹${Number(expenseAgg._sum.amount ?? 0).toFixed(2)}`,
    "",
    "INVENTORY ALERTS",
    `- Active low-stock / expiry alert rows: ${alertCount}`,
    "",
    "SHIFTS / REGISTERS (YESTERDAY OVERLAP)",
    ...shiftLines,
    "",
    "---",
    "This is an automated message from your POS.",
  ].join("\n");

  if (!isSmtpConfigured()) {
    app.log.info({ merchantId }, "Morning briefing skipped: SMTP not configured");
    return;
  }

  const port = config.smtp.port ?? 587;
  const transporter = nodemailer.createTransport({
    host: config.smtp.host!,
    port,
    secure: config.smtp.secure,
    auth:
      config.smtp.user && config.smtp.pass
        ? { user: config.smtp.user, pass: config.smtp.pass }
        : undefined,
  });

  let briefingPdf: Buffer | null = null;
  try {
    const pdfHtml = renderMorningBriefingPdfHtml({
      summaryDateStr,
      timezone: primaryTz,
      businessName,
      salesTotal: Number(salesAgg._sum.grandTotal ?? 0),
      orderCount: salesAgg._count,
      tipsTotal: Number(tipsAgg._sum.amount ?? 0),
      pettyTotal: Number(expenseAgg._sum.amount ?? 0),
      alertCount,
      topLines,
      shiftLines,
    });
    briefingPdf = await generatePdfFromHtml(pdfHtml);
  } catch (err) {
    app.log.warn({ err, merchantId }, "Morning briefing PDF skipped");
  }

  await transporter.sendMail({
    from: config.smtp.from!,
    to: merchant.email,
    subject,
    text: body,
    attachments: briefingPdf
      ? [{ filename: `daily-summary-${summaryDateStr}.pdf`, content: briefingPdf }]
      : undefined,
  });

  await app.redis.set(dedupeKey, "1", "EX", 25 * 3600);
  await app.prisma.merchant.update({
    where: { id: merchantId },
    data: { lastBriefingSentAt: new Date() },
  });
}

export async function syncOwnerMorningBriefingScheduleForMerchant(
  app: FastifyInstance,
  merchantId: string,
  timezone: string,
): Promise<void> {
  try {
    if (!queue) {
      queueConnection = app.redis.duplicate({ maxRetriesPerRequest: null });
      queue = new Queue(QUEUE, {
        connection: queueConnection,
        defaultJobOptions: bullmqDefaultJobOptions,
      });
    }
    await upsertMerchantRepeatableJob(queue, {
      jobName: JOB_NAME,
      jobId: `briefing-${merchantId}`,
      data: { merchantId },
      cronPattern: "0 8 * * *",
      timezone,
    });
  } catch (err) {
    app.log.warn({ err, merchantId }, "Could not sync owner morning briefing schedule");
  }
}

export async function startOwnerMorningBriefingScheduler(app: FastifyInstance): Promise<void> {
  try {
    if (!queueConnection) {
      queueConnection = app.redis.duplicate({ maxRetriesPerRequest: null });
    }
    if (!queue) {
      queue = new Queue(QUEUE, {
        connection: queueConnection,
        defaultJobOptions: bullmqDefaultJobOptions,
      });
    }

    const merchants = await app.prisma.merchant.findMany({
      where: { isActive: true },
      select: { id: true },
    });

    for (const m of merchants) {
      const tz = await primaryOutletTimezone(app, m.id);
      const outlets = await app.prisma.outlet.count({ where: { merchantId: m.id, isActive: true } });
      if (outlets === 0) continue;
      await syncOwnerMorningBriefingScheduleForMerchant(app, m.id, tz);
    }

    const workerConn = queueConnection.duplicate({ maxRetriesPerRequest: null });
    worker = new Worker(
      QUEUE,
      async (job) => {
        const merchantId = (job.data as { merchantId?: string }).merchantId;
        if (!merchantId) return;
        await runOwnerMorningBriefingForMerchant(app, merchantId);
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
        "Owner morning briefing job failed",
      );
    });
    app.log.info("Owner morning briefing BullMQ worker registered (daily 8:00 per-merchant TZ)");
  } catch (err) {
    app.log.warn({ err }, "Owner morning briefing scheduler could not start");
  }
}

export async function stopOwnerMorningBriefingScheduler(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConnection?.disconnect();
  worker = null;
  queue = null;
  queueConnection = null;
}
