import { z } from "zod";

/** `outletId` optional: when omitted, the PIN must match exactly one active outlet with a configured kitchen PIN. */
export const KitchenAuthBodySchema = z.object({
  outletId: z.string().uuid().optional(),
  kitchenPin: z.string().regex(/^\d{4}$/, "kitchenPin must be exactly 4 digits"),
});

export const KitchenQueueQuerySchema = z.object({
  station: z.string().optional(),
});

export const KitchenOrderIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const KitchenOrderItemIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const PatchKitchenOrderStatusBodySchema = z.object({
  status: z.enum(["preparing", "partially_ready", "ready"]),
});

export const PatchKitchenItemStatusBodySchema = z.object({
  status: z.enum(["preparing", "ready"]),
});

export const RecallKitchenOrderBodySchema = z.object({
  reason: z.string().max(500).optional().nullable(),
});
