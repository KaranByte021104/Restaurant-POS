import { OrderStatus, OrderType } from "@prisma/client";
import { z } from "zod";

const OrderItemLineSchema = z.object({
  menuItemId: z.string().uuid(),
  variantId: z.string().uuid().optional().nullable(),
  quantity: z.number().int().positive(),
  addons: z.array(z.string().uuid()).optional(),
  notes: z.string().max(2000).optional().nullable(),
  course: z.enum(["starter", "main", "dessert"]).optional().nullable(),
});

export const CreateOrderBodySchema = z.object({
  serviceMode: z.enum(["dine_in", "takeaway", "delivery"]),
  tableId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  items: z.array(OrderItemLineSchema).min(1),
  /** Extended Sprint 14 — keyed by outlet custom field id */
  customFieldValues: z.record(z.string().uuid(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  staffSelectedPromoRuleIds: z.array(z.string().uuid()).optional(),
});

export const AddOrderItemsBodySchema = z.object({
  items: z.array(OrderItemLineSchema).min(1),
  staffSelectedPromoRuleIds: z.array(z.string().uuid()).optional(),
});

export const PatchStaffPromoPicksBodySchema = z.object({
  staffSelectedPromoRuleIds: z.array(z.string().uuid()),
});

export const OrderIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const OrderItemIdParamSchema = z.object({
  id: z.string().uuid(),
  itemId: z.string().uuid(),
});

export const OrderListQuerySchema = z.object({
  /** Comma-separated OrderStatus values, e.g. `created,sent_to_kitchen` */
  status: z.string().optional(),
  serviceMode: z.nativeEnum(OrderType).optional(),
  tableId: z.string().uuid().optional(),
  staffId: z.string().uuid().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  /** Filter held orders (`true` / `false`) */
  onHold: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().optional(),
});

export const HoldOrderBodySchema = z.object({
  reason: z.string().max(500).optional().nullable(),
});

export const CancelOrderBodySchema = z.object({
  reason: z.string().min(1).max(1000),
  authorizedBy: z.string().uuid().optional().nullable(),
});

export const MergeOrdersBodySchema = z.object({
  sourceOrderId: z.string().uuid(),
  targetOrderId: z.string().uuid(),
});

export const SplitOrderBodySchema = z.object({
  sourceOrderId: z.string().uuid(),
  splitItems: z
    .array(
      z.object({
        orderItemId: z.string().uuid(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

export const FireCourseBodySchema = z.object({
  course: z.enum(["starter", "main", "dessert"]),
});

export const PatchOrderItemBodySchema = z.object({
  quantity: z.number().int().positive().optional(),
  notes: z.string().max(2000).optional().nullable(),
});

export const DeleteOrderItemBodySchema = z.object({
  reason: z.string().min(1).max(500),
});

export const PatchOrderStatusBodySchema = z.object({
  status: z.nativeEnum(OrderStatus),
});

export const ApplyDiscountBodySchema = z
  .object({
    discountType: z.enum(["percentage", "flat"]),
    discountValue: z.number().positive(),
    scope: z.enum(["order_level", "item_level"]),
    orderItemId: z.string().uuid().optional().nullable(),
    reason: z.string().max(500).optional().nullable(),
    authorizedBy: z.string().uuid().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.scope === "item_level" && !data.orderItemId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "orderItemId is required for item_level discounts",
        path: ["orderItemId"],
      });
    }
  });

export const OrderDiscountIdParamSchema = z.object({
  id: z.string().uuid(),
  discountId: z.string().uuid(),
});

export const OrderChargeOverrideBodySchema = z.object({
  chargeId: z.string().uuid(),
  isApplied: z.boolean(),
});

export const FinaliseBillBodySchema = z.object({
  tipAmount: z.number().min(0).optional(),
});

export const LinkOrderCustomerBodySchema = z.object({
  customerId: z.string().uuid(),
});
