import type {
  KdsOrderBumpedSocketPayload,
  KdsOrderRecalledSocketPayload,
  KdsSlaBreachedSocketPayload,
  KotFiredSocketPayload,
  OrderItemStatusUpdatedSocketPayload,
} from "@pos/shared";
import { getIo } from "../plugins/socket.js";

function wrap(outletId: string, payload: Record<string, unknown>) {
  return { outlet_id: outletId, ...payload };
}

/** @deprecated Prefer `emitKotFiredPayload` with typed payload. */
export function emitOrderCreated(outletId: string, order: Record<string, unknown>) {
  try {
    getIo().to(`outlet:${outletId}`).emit("ORDER_CREATED", wrap(outletId, order as Record<string, unknown>));
  } catch {
    /* socket not ready */
  }
}

export function emitOrderStatusUpdated(outletId: string, payload: Record<string, unknown>) {
  try {
    getIo().to(`outlet:${outletId}`).emit("ORDER_STATUS_UPDATED", wrap(outletId, payload));
  } catch {
    /* socket not ready */
  }
}

export function emitKotFiredPayload(outletId: string, payload: KotFiredSocketPayload) {
  try {
    getIo().to(`outlet:${outletId}`).emit("KOT_FIRED", wrap(outletId, payload as unknown as Record<string, unknown>));
  } catch {
    /* socket not ready */
  }
}

export function emitOrderCreatedKotPayload(outletId: string, payload: KotFiredSocketPayload) {
  try {
    getIo().to(`outlet:${outletId}`).emit("ORDER_CREATED", wrap(outletId, payload as unknown as Record<string, unknown>));
  } catch {
    /* socket not ready */
  }
}

/** @deprecated Use `emitKotFiredPayload` */
export function emitKotFired(outletId: string, payload: Record<string, unknown>) {
  try {
    getIo().to(`outlet:${outletId}`).emit("KOT_FIRED", wrap(outletId, payload));
  } catch {
    /* socket not ready */
  }
}

export function emitOrderItemStatusUpdated(outletId: string, payload: OrderItemStatusUpdatedSocketPayload) {
  try {
    getIo()
      .to(`outlet:${outletId}`)
      .emit("ORDER_ITEM_STATUS_UPDATED", wrap(outletId, payload as unknown as Record<string, unknown>));
  } catch {
    /* socket not ready */
  }
}

export function emitKdsOrderBumped(outletId: string, payload: KdsOrderBumpedSocketPayload) {
  try {
    getIo().to(`outlet:${outletId}`).emit("KDS_ORDER_BUMPED", wrap(outletId, payload as unknown as Record<string, unknown>));
  } catch {
    /* socket not ready */
  }
}

export function emitKdsOrderRecalled(outletId: string, payload: KdsOrderRecalledSocketPayload) {
  try {
    getIo()
      .to(`outlet:${outletId}`)
      .emit("KDS_ORDER_RECALLED", wrap(outletId, payload as unknown as Record<string, unknown>));
  } catch {
    /* socket not ready */
  }
}

export function emitKdsSlaBreached(outletId: string, payload: KdsSlaBreachedSocketPayload) {
  try {
    getIo().to(`outlet:${outletId}`).emit("KDS_SLA_BREACHED", wrap(outletId, payload as unknown as Record<string, unknown>));
  } catch {
    /* socket not ready */
  }
}
