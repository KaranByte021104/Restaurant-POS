import { Readable } from "node:stream";
import type { FastifyInstance, FastifyPluginAsync, JwtUser } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission } from "../../middleware/requirePermission";
import { requireOutletId } from "../../utils/outlet-user";
import { resolveStaffId } from "../../services/order.service";
import { listBatchesForItem } from "../../services/inventory-batches.service";
import { getInventoryAlerts } from "../../services/inventory-alerts.service";
import {
  createInventoryItem,
  getInventoryItemDetail,
  listInventoryItems,
  patchInventoryItem,
  softDeleteInventoryItem,
} from "../../services/inventory-items.service";
import { listInventoryMovements } from "../../services/inventory-movements.service";
import { getRecipeCostingReport } from "../../services/inventory-costing.service";
import { deleteRecipeBom, getRecipeBom, replaceRecipeBom } from "../../services/inventory-recipe.service";
import { recordStockIn, recordStockOut, recordWastage } from "../../services/inventory-stock.service";
import { getInventoryExpiryReport } from "../../services/inventory-expiry-report.service";
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  getPurchaseOrderDetail,
  listPurchaseOrders,
  patchPurchaseOrderDraft,
  receivePurchaseOrder,
  sendPurchaseOrder,
} from "../../services/purchase-order.service";
import {
  createPettyCash,
  iteratePettyCashCsv,
  listPettyCash,
  listPettyCashCategories,
} from "../../services/petty-cash.service";
import {
  createSupplier,
  getSupplierDetail,
  listSuppliers,
  patchSupplier,
  softDeleteSupplier,
} from "../../services/supplier.service";
import {
  CancelPurchaseOrderBodySchema,
  CreateInventoryItemBodySchema,
  CreatePettyCashBodySchema,
  CreatePurchaseOrderBodySchema,
  CreateSupplierBodySchema,
  InventoryBatchItemIdParamSchema,
  InventoryItemIdParamSchema,
  InventoryItemsListQuerySchema,
  MovementsListQuerySchema,
  PatchInventoryItemBodySchema,
  PatchPurchaseOrderBodySchema,
  PatchSupplierBodySchema,
  PettyCashListQuerySchema,
  PurchaseOrderIdParamSchema,
  PurchaseOrdersListQuerySchema,
  ReceivePurchaseOrderBodySchema,
  RecipeBomMenuItemIdParamSchema,
  RecipeBomReplaceBodySchema,
  StockInBodySchema,
  StockOutBodySchema,
  SupplierIdParamSchema,
  SuppliersListQuerySchema,
  WastageBodySchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

function serializeMovementRow(m: {
  id: string;
  movementType: string;
  quantity: unknown;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: Date;
  inventoryItem: { name: string };
  staff: { fullName: string | null } | null;
}) {
  return {
    id: m.id,
    itemName: m.inventoryItem.name,
    movementType: m.movementType,
    movementLabel:
      {
        stock_in: "Stock in",
        adjustment: "Adjustment",
        wastage: "Wastage",
        transfer: "Transfer",
        bom_consumption: "Recipe (order)",
      }[m.movementType] ?? m.movementType,
    quantity: Number(m.quantity),
    staffName: m.staff?.fullName ?? null,
    notes: m.reason,
    referenceType: m.referenceType,
    referenceId: m.referenceId,
    recordedAt: m.createdAt.toISOString(),
  };
}

export const inventoryRoutes: FastifyPluginAsync = async (fastify) => {
  const pre = [...authOutlet(fastify), requireAnyPermission("canManageOutlets", "can_view_inventory")];

  fastify.get("/items", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    const q = InventoryItemsListQuerySchema.parse(request.query);
    return listInventoryItems(fastify, outletId, q as Record<string, unknown>);
  });

  fastify.post("/items", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const body = CreateInventoryItemBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return createInventoryItem(fastify, outletId, user.merchant_id, staffId, body as Record<string, unknown>);
  });

  fastify.get("/items/:id", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    const { id } = InventoryItemIdParamSchema.parse(request.params);
    return getInventoryItemDetail(fastify, outletId, id);
  });

  fastify.patch("/items/:id", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const { id } = InventoryItemIdParamSchema.parse(request.params);
    const body = PatchInventoryItemBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return patchInventoryItem(fastify, outletId, user.merchant_id, staffId, id, body as Record<string, unknown>);
  });

  fastify.delete("/items/:id", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const { id } = InventoryItemIdParamSchema.parse(request.params);
    const staffId = await resolveStaffId(fastify, user);
    return softDeleteInventoryItem(fastify, outletId, user.merchant_id, staffId, id);
  });

  fastify.get("/batches/:itemId", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    const { itemId } = InventoryBatchItemIdParamSchema.parse(request.params);
    return listBatchesForItem(fastify, outletId, itemId);
  });

  fastify.post("/stock-in", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const body = StockInBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    const receivedById = body.receivedBy?.trim() || staffId;
    return recordStockIn(fastify, outletId, user.merchant_id, staffId, {
      inventoryItemId: body.inventoryItemId,
      quantityReceived: body.quantityReceived,
      unitCost: body.unitCost,
      expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
      supplierId: body.supplierId ?? null,
      purchaseOrderId: body.purchaseOrderId ?? null,
      receivedById,
    });
  });

  fastify.post("/stock-out", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const body = StockOutBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return recordStockOut(fastify, outletId, user.merchant_id, {
      inventoryItemId: body.inventoryItemId,
      quantity: body.quantity,
      movementType: body.movementType,
      notes: body.notes,
      warehouseId: body.warehouseId ?? null,
      staffId,
    });
  });

  fastify.get("/recipe-bom/:menuItemId", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    const { menuItemId } = RecipeBomMenuItemIdParamSchema.parse(request.params);
    return getRecipeBom(fastify, outletId, menuItemId);
  });

  fastify.post("/recipe-bom", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const body = RecipeBomReplaceBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return replaceRecipeBom(fastify, outletId, user.merchant_id, staffId, body.menuItemId, body.lines);
  });

  fastify.delete("/recipe-bom/:menuItemId", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const { menuItemId } = RecipeBomMenuItemIdParamSchema.parse(request.params);
    const staffId = await resolveStaffId(fastify, user);
    return deleteRecipeBom(fastify, outletId, user.merchant_id, staffId, menuItemId);
  });

  fastify.get("/movements", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    const q = MovementsListQuerySchema.parse(request.query);
    return listInventoryMovements(fastify, outletId, q as Record<string, unknown>);
  });

  fastify.post("/wastage", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const body = WastageBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    const wastedById = body.wastedBy?.trim() || staffId;
    const { wastage, movement } = await recordWastage(fastify, outletId, user.merchant_id, {
      inventoryItemId: body.inventoryItemId,
      quantity: body.quantity,
      reason: body.reason,
      wastedById,
    });
    return {
      wastage: {
        id: wastage.id,
        inventoryItemId: wastage.inventoryItemId,
        quantity: Number(wastage.quantity),
        reason: wastage.reason,
        createdAt: wastage.createdAt.toISOString(),
      },
      movement: movement ? serializeMovementRow(movement) : null,
    };
  });

  fastify.get("/alerts", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    return getInventoryAlerts(fastify, outletId);
  });

  fastify.get("/recipe-costing", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    return getRecipeCostingReport(fastify, outletId);
  });

  fastify.get("/suppliers", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const q = SuppliersListQuerySchema.parse(request.query);
    return listSuppliers(fastify, user.merchant_id, q);
  });

  fastify.post("/suppliers", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const body = CreateSupplierBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return createSupplier(fastify, user.merchant_id, staffId, body);
  });

  fastify.get("/suppliers/:id", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const { id } = SupplierIdParamSchema.parse(request.params);
    return getSupplierDetail(fastify, user.merchant_id, id);
  });

  fastify.patch("/suppliers/:id", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const { id } = SupplierIdParamSchema.parse(request.params);
    const body = PatchSupplierBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return patchSupplier(fastify, user.merchant_id, staffId, id, body as Record<string, unknown>);
  });

  fastify.delete("/suppliers/:id", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const { id } = SupplierIdParamSchema.parse(request.params);
    const staffId = await resolveStaffId(fastify, user);
    return softDeleteSupplier(fastify, user.merchant_id, staffId, id);
  });

  fastify.get("/purchase-orders", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    const q = PurchaseOrdersListQuerySchema.parse(request.query);
    return listPurchaseOrders(fastify, outletId, q);
  });

  fastify.post("/purchase-orders", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const body = CreatePurchaseOrderBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return createPurchaseOrder(fastify, outletId, user.merchant_id, staffId, body);
  });

  fastify.get("/purchase-orders/:id", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    const { id } = PurchaseOrderIdParamSchema.parse(request.params);
    return getPurchaseOrderDetail(fastify, outletId, id);
  });

  fastify.patch("/purchase-orders/:id", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const { id } = PurchaseOrderIdParamSchema.parse(request.params);
    const body = PatchPurchaseOrderBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return patchPurchaseOrderDraft(fastify, outletId, user.merchant_id, staffId, id, body);
  });

  fastify.patch("/purchase-orders/:id/send", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const { id } = PurchaseOrderIdParamSchema.parse(request.params);
    const staffId = await resolveStaffId(fastify, user);
    return sendPurchaseOrder(fastify, outletId, user.merchant_id, staffId, id);
  });

  fastify.post("/purchase-orders/:id/receive", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const { id } = PurchaseOrderIdParamSchema.parse(request.params);
    const body = ReceivePurchaseOrderBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return receivePurchaseOrder(fastify, outletId, user.merchant_id, staffId, id, body);
  });

  fastify.patch("/purchase-orders/:id/cancel", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const { id } = PurchaseOrderIdParamSchema.parse(request.params);
    const body = CancelPurchaseOrderBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return cancelPurchaseOrder(fastify, outletId, user.merchant_id, staffId, id, body.reason);
  });

  fastify.get("/expiry-report", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    return getInventoryExpiryReport(fastify, outletId);
  });

  fastify.get("/petty-cash/categories", { preHandler: pre }, async (request) => {
    const outletId = requireOutletId(request.user as JwtUser);
    return listPettyCashCategories(fastify, outletId);
  });

  fastify.get("/petty-cash", { preHandler: pre }, async (request, reply) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const q = PettyCashListQuerySchema.parse(request.query);
    const wantsCsv =
      q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv");
    if (wantsCsv) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="petty-cash.csv"');
      const stream = Readable.from(
        iteratePettyCashCsv(fastify, outletId, {
          category: q.category ?? null,
          dateFrom: q.dateFrom ?? null,
          dateTo: q.dateTo ?? null,
        }),
      );
      return reply.send(stream);
    }
    return listPettyCash(fastify, outletId, q);
  });

  fastify.post("/petty-cash", { preHandler: pre }, async (request) => {
    const user = request.user as JwtUser;
    const outletId = requireOutletId(user);
    const body = CreatePettyCashBodySchema.parse(request.body);
    const staffId = await resolveStaffId(fastify, user);
    return createPettyCash(fastify, outletId, user.merchant_id, staffId, body);
  });
};
