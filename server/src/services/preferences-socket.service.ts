import { getIo } from "../plugins/socket.js";

export function emitAdditionalChargesUpdated(outletId: string, payload?: { chargeId: string; isActive: boolean }) {
  try {
    getIo().to(`outlet:${outletId}`).emit("ADDITIONAL_CHARGES_UPDATED", {
      outletId,
      ...(payload ?? {}),
    });
  } catch {
    /* socket not ready */
  }
}

export function emitOutletPreferencesUpdated(outletId: string, preferences: Record<string, unknown>) {
  try {
    getIo().to(`outlet:${outletId}`).emit("PREFERENCES_UPDATED", preferences);
  } catch {
    /* socket not ready */
  }
}

export function emitPromoRulesUpdated(outletId: string) {
  try {
    getIo().to(`outlet:${outletId}`).emit("PROMO_RULES_UPDATED", { outletId });
  } catch {
    /* socket not ready */
  }
}

export function emitTaxGroupsUpdated(outletId: string) {
  try {
    getIo().to(`outlet:${outletId}`).emit("TAX_GROUPS_UPDATED", { outletId });
  } catch {
    /* socket not ready */
  }
}
