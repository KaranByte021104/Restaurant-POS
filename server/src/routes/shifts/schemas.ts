import { z } from "zod";

export const OpenShiftBodySchema = z.object({
  register_id: z.string().uuid(),
  opening_float: z.number().nonnegative(),
});

export const CloseShiftBodySchema = z.object({
  register_id: z.string().uuid(),
  closing_float: z.number().nonnegative(),
  notes: z.string().max(500).optional(),
});

export const ShiftListQuerySchema = z.object({
  register_id: z.string().uuid().optional(),
  staff_id: z.string().uuid().optional(),
  date_from: z.string().optional(),
  date_to: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  page_size: z.coerce.number().int().positive().max(100).optional(),
});

export const ShiftIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const ShiftReportQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
});
