import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { OrderServiceMode } from "../types/orders";

export type CartLine = {
  localId: string;
  menuItemId: string;
  /** Snapshot for UI and line totals without re-querying menu. */
  name: string;
  variantName?: string | null;
  addonSummary?: string;
  unitPriceSnapshot: number;
  variantId?: string | null;
  addons: string[];
  quantity: number;
  notes: string | null;
  course: string | null;
};

function newLocalId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `L-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function fingerprint(line: Pick<CartLine, "menuItemId" | "variantId" | "addons" | "notes">) {
  const a = [...line.addons].sort().join("\0");
  return `${line.menuItemId}|${line.variantId ?? ""}|${a}|${line.notes ?? ""}`;
}

type CartState = {
  serviceMode: OrderServiceMode;
  tableId: string | null;
  tableName: string | null;
  orderId: string | null;
  items: CartLine[];
  pendingItems: CartLine[];
  /** Sprint 14 — outlet custom field values keyed by field id */
  customFieldValues: Record<string, string | number | boolean>;
  /** Waiter opt-in promo rule ids (staff-opt-in rules only). */
  staffPromoPickIds: string[];
  setStaffPromoPickIds: (ids: string[]) => void;
  toggleStaffPromoPick: (ruleId: string, on: boolean) => void;
  resetNewOrder: (ctx: {
    serviceMode: OrderServiceMode;
    tableId: string | null;
    tableName: string | null;
  }) => void;
  setExistingOrderContext: (orderId: string) => void;
  clearSession: () => void;
  clearPendingItems: () => void;
  setCustomFieldValue: (fieldId: string, value: string | number | boolean) => void;
  removeCustomFieldValue: (fieldId: string) => void;
  addLine: (line: Omit<CartLine, "localId"> & { localId?: string }) => void;
  incrementLine: (localId: string, delta: number) => void;
  removeLine: (localId: string) => void;
  setLineNotes: (localId: string, notes: string | null) => void;
  setLineCourse: (localId: string, course: string | null) => void;
  setOrderId: (id: string | null) => void;
};

const empty = (): Pick<
  CartState,
  | "serviceMode"
  | "tableId"
  | "tableName"
  | "orderId"
  | "items"
  | "pendingItems"
  | "customFieldValues"
  | "staffPromoPickIds"
> => ({
  serviceMode: "dine_in",
  tableId: null,
  tableName: null,
  orderId: null,
  items: [],
  pendingItems: [],
  customFieldValues: {},
  staffPromoPickIds: [],
});

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      ...empty(),
      resetNewOrder: (ctx) =>
        set({
          ...empty(),
          serviceMode: ctx.serviceMode,
          tableId: ctx.tableId,
          tableName: ctx.tableName,
          orderId: null,
          customFieldValues: {},
          staffPromoPickIds: [],
        }),
      setExistingOrderContext: (orderId) =>
        set({
          orderId,
          items: [],
          pendingItems: [],
          customFieldValues: {},
          staffPromoPickIds: [],
        }),
      clearSession: () => set(empty()),
      clearPendingItems: () => set((s) => ({ ...s, pendingItems: [] })),
      setOrderId: (orderId) => set({ orderId }),
      setStaffPromoPickIds: (ids) => set({ staffPromoPickIds: [...ids] }),
      toggleStaffPromoPick: (ruleId, on) =>
        set((s) => {
          const has = s.staffPromoPickIds.includes(ruleId);
          if (on && has) return s;
          if (!on && !has) return s;
          const next = on
            ? [...s.staffPromoPickIds, ruleId]
            : s.staffPromoPickIds.filter((id) => id !== ruleId);
          return { ...s, staffPromoPickIds: next };
        }),
      setCustomFieldValue: (fieldId, value) =>
        set((s) => ({
          ...s,
          customFieldValues: { ...s.customFieldValues, [fieldId]: value },
        })),
      removeCustomFieldValue: (fieldId) =>
        set((s) => {
          const next = { ...s.customFieldValues };
          delete next[fieldId];
          return { ...s, customFieldValues: next };
        }),
      addLine: (line) => {
        const fp = fingerprint(line);
        set((s) => {
          const bucket = s.orderId ? s.pendingItems : s.items;
          const idx = bucket.findIndex((b) => fingerprint(b) === fp);
          if (idx >= 0) {
            const next = bucket.map((b, i) =>
              i === idx ? { ...b, quantity: b.quantity + line.quantity } : b,
            );
            return s.orderId ? { ...s, pendingItems: next } : { ...s, items: next };
          }
          const row: CartLine = {
            localId: line.localId ?? newLocalId(),
            menuItemId: line.menuItemId,
            name: line.name,
            variantName: line.variantName ?? null,
            addonSummary: line.addonSummary ?? "",
            unitPriceSnapshot: line.unitPriceSnapshot,
            variantId: line.variantId ?? null,
            addons: [...line.addons],
            quantity: line.quantity,
            notes: line.notes ?? null,
            course: line.course ?? null,
          };
          return s.orderId
            ? { ...s, pendingItems: [...s.pendingItems, row] }
            : { ...s, items: [...s.items, row] };
        });
      },
      incrementLine: (localId, delta) => {
        set((s) => {
          const patchBucket = (bucket: CartLine[]) => {
            const next = bucket
              .map((b) => (b.localId === localId ? { ...b, quantity: b.quantity + delta } : b))
              .filter((b) => b.quantity > 0);
            return next;
          };
          if (s.orderId) return { ...s, pendingItems: patchBucket(s.pendingItems) };
          return { ...s, items: patchBucket(s.items) };
        });
      },
      removeLine: (localId) => {
        set((s) => {
          if (s.orderId) {
            return { ...s, pendingItems: s.pendingItems.filter((b) => b.localId !== localId) };
          }
          return { ...s, items: s.items.filter((b) => b.localId !== localId) };
        });
      },
      setLineNotes: (localId, notes) => {
        set((s) => {
          const map = (bucket: CartLine[]) =>
            bucket.map((b) => (b.localId === localId ? { ...b, notes } : b));
          if (s.orderId) return { ...s, pendingItems: map(s.pendingItems) };
          return { ...s, items: map(s.items) };
        });
      },
      setLineCourse: (localId, course) => {
        set((s) => {
          const map = (bucket: CartLine[]) =>
            bucket.map((b) => (b.localId === localId ? { ...b, course } : b));
          if (s.orderId) return { ...s, pendingItems: map(s.pendingItems) };
          return { ...s, items: map(s.items) };
        });
      },
    }),
    {
      name: "pos-order-cart",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({
        serviceMode: s.serviceMode,
        tableId: s.tableId,
        tableName: s.tableName,
        orderId: s.orderId,
        items: s.items,
        pendingItems: s.pendingItems,
        customFieldValues: s.customFieldValues,
        staffPromoPickIds: s.staffPromoPickIds,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<CartState> | undefined;
        return {
          ...current,
          ...p,
          staffPromoPickIds: Array.isArray(p?.staffPromoPickIds) ? p.staffPromoPickIds : current.staffPromoPickIds,
        };
      },
    },
  ),
);
