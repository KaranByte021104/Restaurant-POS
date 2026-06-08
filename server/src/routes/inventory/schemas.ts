import { z } from "zod";

export const InventoryItemsListQuerySchema = z.object({
  isLowStock: z.enum(["true", "1"]).optional(),
  category: z.string().optional(),
  search: z.string().optional(),
});

export const InventoryItemIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const InventoryBatchItemIdParamSchema = z.object({
  itemId: z.string().uuid(),
});

export const RecipeBomMenuItemIdParamSchema = z.object({
  menuItemId: z.string().uuid(),
});

export const CreateInventoryItemBodySchema = z.object({
  name: z.string().min(1),
  sku: z.string().max(120).optional().nullable(),
  unit: z.string().min(1).max(32).optional(),
  reorderThreshold: z.number().nonnegative().optional(),
  reorderLevel: z.number().nonnegative().optional(),
  trackExpiry: z.boolean().optional(),
  expiryAlertDays: z.number().int().min(0).max(3650).optional(),
  valuationMethod: z.string().max(32).optional(),
  category: z.string().max(120).optional().nullable(),
  metadata: z.any().optional(),
});

export const PatchInventoryItemBodySchema = CreateInventoryItemBodySchema.partial();

export const StockInBodySchema = z.object({
  inventoryItemId: z.string().uuid(),
  quantityReceived: z.number().positive(),
  unitCost: z.number().nonnegative(),
  expiryDate: z.string().optional().nullable(),
  supplierId: z.string().uuid().optional().nullable(),
  purchaseOrderId: z.string().uuid().optional().nullable(),
  receivedBy: z.string().uuid().optional().nullable(),
});

export const StockOutBodySchema = z.object({
  inventoryItemId: z.string().uuid(),
  quantity: z.number().positive(),
  movementType: z.enum(["adjustment", "wastage", "transfer"]),
  notes: z.string().min(1).max(2000),
  warehouseId: z.string().uuid().optional().nullable(),
});

export const RecipeBomReplaceBodySchema = z.object({
  menuItemId: z.string().uuid(),
  lines: z
    .array(
      z.object({
        inventoryItemId: z.string().uuid(),
        quantityPerServing: z.number().positive(),
        unit: z.string().min(1).max(32),
      }),
    )
    .default([]),
});

export const MovementsListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  inventoryItemId: z.string().uuid().optional(),
  movementType: z.string().max(64).optional(),
  /** Comma-separated movement types for multi-filter, e.g. `stock_in,wastage`. */
  movementTypes: z.string().max(500).optional(),
  staffId: z.string().uuid().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export const WastageBodySchema = z.object({
  inventoryItemId: z.string().uuid(),
  quantity: z.number().positive(),
  reason: z.string().min(1).max(2000),
  wastedBy: z.string().uuid().optional().nullable(),
});

export const SuppliersListQuerySchema = z.object({
  search: z.string().optional(),
});

export const SupplierIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const CreateSupplierBodySchema = z.object({
  name: z.string().min(1).max(200),
  contactName: z.string().max(200).optional().nullable(),
  phone: z.string().max(40).optional().nullable(),
  email: z.string().max(200).optional().nullable(),
  address: z.string().max(2000).optional().nullable(),
  gstin: z.string().max(15).optional().nullable(),
  paymentTerms: z.string().max(500).optional().nullable(),
});

export const PatchSupplierBodySchema = CreateSupplierBodySchema.partial();

export const PurchaseOrdersListQuerySchema = z.object({
  supplierId: z.string().uuid().optional(),
  status: z
    .enum([
      "draft",
      "sent",
      "partially_received",
      "received",
      "closed_with_variance",
      "cancelled",
    ])
    .optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  expectedDateFrom: z.string().optional(),
  expectedDateTo: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export const PurchaseOrderIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const CreatePurchaseOrderBodySchema = z.object({
  supplierId: z.string().uuid(),
  expectedDeliveryDate: z.string().optional().nullable(),
  notes: z.string().max(5000).optional().nullable(),
  lineItems: z
    .array(
      z.object({
        inventoryItemId: z.string().uuid(),
        quantityOrdered: z.number().positive(),
        unitCost: z.number().nonnegative(),
      }),
    )
    .min(1),
});

export const PatchPurchaseOrderBodySchema = z.object({
  expectedDeliveryDate: z.string().optional().nullable(),
  notes: z.string().max(5000).optional().nullable(),
  lineItems: z
    .array(
      z.object({
        inventoryItemId: z.string().uuid(),
        quantityOrdered: z.number().positive(),
        unitCost: z.number().nonnegative(),
      }),
    )
    .min(1)
    .optional(),
});

export const ReceivePurchaseOrderBodySchema = z.object({
  receivedItems: z
    .array(
      z.object({
        lineItemId: z.string().uuid(),
        quantityReceived: z.number().positive(),
        unitCost: z.number().nonnegative(),
        expiryDate: z.string().optional().nullable(),
      }),
    )
    .min(1),
  deliveryComplete: z.boolean().optional(),
});

export const CancelPurchaseOrderBodySchema = z.object({
  reason: z.string().min(1).max(2000),
});

export const PettyCashListQuerySchema = z.object({
  category: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  export: z.enum(["csv"]).optional(),
});

export const CreatePettyCashBodySchema = z.object({
  amount: z.number(),
  category: z.string().min(1).max(120),
  description: z.string().min(1).max(2000),
  receiptReference: z.string().max(500).optional().nullable(),
});
