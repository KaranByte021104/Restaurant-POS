import { z } from "zod";

export const ReservationStatusSchema = z.enum([
  "pending",
  "confirmed",
  "arrived",
  "seated",
  "completed",
  "no_show",
  "cancelled",
]);

export const ReservationIdParamSchema = z.object({ id: z.string().uuid() });

export const ReservationListQuerySchema = z.object({
  date: z.string(),
  status: z.string().optional(),
  tableId: z.string().uuid().optional(),
});

export const CreateReservationBodySchema = z.object({
  guestName: z.string().min(1),
  guestPhone: z.string().min(10).max(10),
  guestEmail: z.string().email().optional().nullable(),
  partySize: z.number().int().positive(),
  reservationDate: z.string(),
  reservationTime: z.string().regex(/^\d{2}:\d{2}$/),
  slotDurationMinutes: z.number().int().min(5).max(1440).optional().nullable(),
  tableId: z.string().uuid().optional().nullable(),
  specialRequests: z.string().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
});

export const PatchReservationBodySchema = z
  .object({
    guestName: z.string().min(1).optional(),
    guestPhone: z.string().min(10).max(10).optional(),
    guestEmail: z.string().email().optional().nullable(),
    partySize: z.number().int().positive().optional(),
    tableId: z.string().uuid().optional().nullable(),
    specialRequests: z.string().optional().nullable(),
    slotDurationMinutes: z.number().int().min(5).max(1440).optional(),
    reservationDate: z.string().optional(),
    reservationTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    status: ReservationStatusSchema.optional(),
    reason: z.string().optional().nullable(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required." });

export const AvailabilityQuerySchema = z.object({
  date: z.string(),
  partySize: z.coerce.number().int().positive(),
  duration: z.coerce.number().int().min(5).max(1440).optional(),
});

export const CalendarQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
});

export const NoShowReportQuerySchema = z.object({
  dateFrom: z.string(),
  dateTo: z.string(),
});
