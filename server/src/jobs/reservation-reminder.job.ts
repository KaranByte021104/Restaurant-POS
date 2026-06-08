import type { FastifyInstance } from "fastify";
import { Queue, Worker } from "bullmq";
import nodemailer from "nodemailer";
import { config, isSmtpConfigured } from "../config.js";
import { bullmqDefaultJobOptions } from "./bullmq-defaults.js";

const QUEUE = "reservations-notify";
const JOB_SCAN = "scan-reservation-reminders";
const JOB_REMINDER = "send-reservation-reminder";
const JOB_CONFIRMATION = "send-reservation-confirmation";

type RedisConn = FastifyInstance["redis"];

let queueConn: RedisConn | null = null;
let queue: Queue | null = null;
let worker: Worker | null = null;

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function reservationStartEpoch(date: Date, time: string): number {
  const ds = ymd(date);
  return new Date(`${ds}T${time}:00`).getTime();
}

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

export async function enqueueReservationConfirmationEmail(
  app: FastifyInstance,
  data: { reservationId: string; outletId: string; reason: "created" | "confirmed" },
) {
  const q = await ensureQueue(app);
  await q.add(JOB_CONFIRMATION, data, { removeOnComplete: { count: 100 } });
}

async function sendEmail(
  to: string,
  subject: string,
  text: string,
) {
  if (!isSmtpConfigured()) return;
  const transporter = nodemailer.createTransport({
    host: config.smtp.host!,
    port: config.smtp.port ?? 587,
    secure: config.smtp.secure,
    auth: config.smtp.user && config.smtp.pass ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
  await transporter.sendMail({ from: config.smtp.from!, to, subject, text });
}

export async function startReservationReminderWorker(app: FastifyInstance): Promise<void> {
  try {
    const q = await ensureQueue(app);
    if (!worker) {
      const workerConn = queueConn!.duplicate({ maxRetriesPerRequest: null });
      worker = new Worker(
        QUEUE,
        async (job) => {
          if (job.name === JOB_SCAN) {
            const now = Date.now();
            const minAt = now + 30 * 60_000;
            const maxAt = now + 45 * 60_000;
            const dateSet = new Set([
              ymd(new Date(minAt)),
              ymd(new Date(maxAt)),
            ]);
            const dates = [...dateSet].map((d) => new Date(`${d}T00:00:00.000Z`));

            const rows = await app.prisma.reservation.findMany({
              where: {
                isActive: true,
                status: "confirmed",
                reservationDate: { in: dates },
              },
              select: {
                id: true,
                outletId: true,
                reservationDate: true,
                reservationTime: true,
              },
            });
            for (const r of rows) {
              const at = reservationStartEpoch(r.reservationDate, r.reservationTime);
              if (at < minAt || at > maxAt) continue;
              await q.add(
                JOB_REMINDER,
                { reservationId: r.id, outletId: r.outletId },
                { removeOnComplete: { count: 200 } },
              );
            }
            return;
          }

          if (job.name === JOB_REMINDER) {
            const { reservationId, outletId } = job.data as { reservationId?: string; outletId?: string };
            if (!reservationId || !outletId) return;
            const dedupeKey = `reminder_sent:${reservationId}`;
            const already = await app.redis.get(dedupeKey);
            if (already) return;

            const reservation = await app.prisma.reservation.findFirst({
              where: { id: reservationId, outletId, isActive: true, status: "confirmed" },
              include: { outlet: true },
            });
            if (!reservation) return;

            // TODO: Sprint 21 wire up actual SMS provider
            app.log.info(
              {
                reservationId,
                guestPhone: reservation.guestPhone,
                reservationDate: reservation.reservationDate,
                reservationTime: reservation.reservationTime,
              },
              "[SMS placeholder] reservation reminder",
            );

            if (reservation.guestEmail) {
              await sendEmail(
                reservation.guestEmail,
                `Reservation reminder — ${reservation.outlet.name}`,
                `Reminder: your reservation is at ${reservation.reservationTime} on ${ymd(
                  reservation.reservationDate,
                )}.`,
              );
            }
            await app.redis.set(dedupeKey, "1", "EX", 2 * 60 * 60);
            return;
          }

          if (job.name === JOB_CONFIRMATION) {
            const { reservationId, outletId, reason } = job.data as {
              reservationId?: string;
              outletId?: string;
              reason?: "created" | "confirmed";
            };
            if (!reservationId || !outletId) return;
            const reservation = await app.prisma.reservation.findFirst({
              where: { id: reservationId, outletId, isActive: true },
              include: { outlet: true },
            });
            if (!reservation?.guestEmail) return;
            await sendEmail(
              reservation.guestEmail,
              `Reservation ${reason === "confirmed" ? "confirmed" : "received"} — ${reservation.outlet.name}`,
              [
                `Guest: ${reservation.guestName}`,
                `Date: ${ymd(reservation.reservationDate)}`,
                `Time: ${reservation.reservationTime}`,
                `Party size: ${reservation.partySize}`,
                `Outlet: ${reservation.outlet.name}`,
                `Address: ${reservation.outlet.addressLine1 ?? ""} ${reservation.outlet.city ?? ""}`.trim(),
                "",
                "Cancellation policy applies as per outlet terms.",
              ].join("\n"),
            );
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
          "Reservation notification job failed",
        );
      });
    }

    /**
     * Poll every 15 minutes and look 30-45 minutes ahead.
     * This pairing ensures each confirmed reservation lands in exactly one polling window.
     */
    await q.add(
      JOB_SCAN,
      {},
      {
        repeat: { pattern: "*/15 * * * *", tz: "UTC" },
        jobId: JOB_SCAN,
        removeOnComplete: { count: 20 },
      },
    );
    app.log.info("Reservation reminder BullMQ worker registered");
  } catch (err) {
    app.log.warn({ err }, "Reservation reminder worker could not start");
  }
}

export async function stopReservationReminderWorker(): Promise<void> {
  await worker?.close();
  await queue?.close();
  queueConn?.disconnect();
  worker = null;
  queue = null;
  queueConn = null;
}
