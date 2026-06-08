import { z } from "zod";

export const CustomerIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const CustomerListQuerySchema = z.object({
  q: z.string().optional(),
  loyaltyTier: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  minSpend: z.coerce.number().nonnegative().optional(),
  maxSpend: z.coerce.number().nonnegative().optional(),
  sort: z.enum(["totalSpend", "totalOrders", "lastSeenAt", "createdAt"]).optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().optional(),
  includeLoyalty: z.coerce.boolean().optional(),
});

export const CreateCustomerBodySchema = z.object({
  name: z.string().min(1),
  mobile: z.string().min(10).max(10),
  email: z.string().email().optional().nullable(),
  birthday: z.string().optional().nullable(),
  anniversary: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
});

export const PatchCustomerBodySchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional().nullable(),
  birthday: z.string().optional().nullable(),
  anniversary: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
});

export const CustomerSearchQuerySchema = z.object({
  q: z.string().min(1),
});

export const RedeemLoyaltyBodySchema = z.object({
  orderId: z.string().uuid(),
  pointsToRedeem: z.number().int().positive(),
});

export const AdjustLoyaltyBodySchema = z.object({
  points: z.number().int().refine((n) => n !== 0, "points must be non-zero"),
  reason: z.string().min(1),
});
