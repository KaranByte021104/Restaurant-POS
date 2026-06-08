import { z } from "zod";

export const AuditLogListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  eventType: z.string().max(200).optional(),
  staffId: z.string().uuid().optional(),
  entityType: z.string().max(120).optional(),
  entityId: z.string().max(120).optional(),
  dateFrom: z.string().max(40).optional(),
  dateTo: z.string().max(40).optional(),
});
