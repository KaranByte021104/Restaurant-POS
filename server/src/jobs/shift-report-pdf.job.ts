import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import nodemailer from "nodemailer";
import { formatInTimeZone } from "date-fns-tz";
import type Redis from "ioredis";
import { config, isSmtpConfigured } from "../config.js";
import { getShiftReportDataInternal } from "../services/shift-report-data.service.js";
import { renderShiftReportHtml } from "../templates/shiftReport.html.js";
import { generatePdfFromHtml } from "../utils/pdfGenerator.js";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";

const QUEUE = "generate-shift-report-pdf";

type RedisConn = FastifyInstance["redis"];

let worker: Worker | null = null;
let queue: Queue | null = null;
let queueConnection: RedisConn | null = null;

export async function enqueueShiftReportPdfJob(
  app: FastifyInstance,
  data: { shiftId: string; outletId: string },
): Promise<void> {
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
    await queue.add("generate-shift-report-pdf", data, { removeOnComplete: { count: 100 } });
  } catch (err) {
    app.log.warn({ err, data }, "Enqueue shift report PDF failed");
  }
}

export async function startShiftReportPdfWorker(app: FastifyInstance): Promise<void> {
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
    if (worker) return;

    const workerConn = queueConnection.duplicate({ maxRetriesPerRequest: null });
    worker = new Worker(
      QUEUE,
      async (job) => {
        const { shiftId, outletId } = job.data as { shiftId?: string; outletId?: string };
        if (!shiftId || !outletId) return;

        const shift = await app.prisma.shift.findFirst({
          where: { id: shiftId, outletId, isActive: true, status: "closed" },
          include: {
            outlet: { select: { name: true, timezone: true, merchantId: true } },
            register: { select: { name: true } },
            staff: { select: { email: true, fullName: true } },
          },
        });
        if (!shift) return;

        const report = await getShiftReportDataInternal(app, outletId, shiftId, 1);
        const html = renderShiftReportHtml(report);
        const pdf = await generatePdfFromHtml(html);

        const merchant = await app.prisma.merchant.findFirst({
          where: { id: shift.outlet.merchantId, isActive: true },
          select: { email: true, legalName: true, tradeName: true },
        });

        const to = shift.staff.email?.trim() || merchant?.email?.trim();
        if (!to) {
          app.log.warn({ shiftId }, "Shift report email skipped: no staff or merchant email");
          return;
        }
        if (!isSmtpConfigured()) {
          app.log.warn("Shift report email skipped: SMTP not configured");
          return;
        }

        const closed = shift.closedAt ?? new Date();
        const dateStr = formatInTimeZone(closed, shift.outlet.timezone, "yyyy-MM-dd");
        const subject = `Shift Report — ${shift.register.name} — ${dateStr}`;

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

        await transporter.sendMail({
          from: config.smtp.from!,
          to,
          subject,
          text: `Shift closed for ${shift.outlet.name} / ${shift.register.name}. PDF summary is attached.`,
          attachments: [{ filename: `shift-report-${shiftId.slice(0, 8)}.pdf`, content: pdf }],
        });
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
        "Shift report PDF job failed",
      );
    });
    app.log.info("Shift report PDF BullMQ worker registered");
  } catch (err) {
    app.log.warn({ err }, "Shift report PDF worker could not start");
  }
}

export async function stopShiftReportPdfWorker(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConnection?.disconnect();
  worker = null;
  queue = null;
  queueConnection = null;
}
