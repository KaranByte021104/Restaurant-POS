import type { KotFiredSocketPayload } from "@pos/shared";
import { tableNameOrModeFromOrder } from "../lib/kdsLabels.js";
import type { OrderDetailRow } from "./order-payload.js";

function maxSlaMinsForOrderItems(items: OrderDetailRow["items"]): number {
  let m = 0;
  for (const it of items) {
    const sla = it.menuItem.category?.slaMins;
    if (sla != null && sla > m) m = sla;
  }
  return m;
}

function kotIsUrgent(receivedAt: Date, maxSlaMins: number, now: Date): boolean {
  if (maxSlaMins <= 0) return false;
  return (now.getTime() - receivedAt.getTime()) / 60_000 > maxSlaMins;
}

/** One socket payload per kitchen ticket (station). */
export function buildKotPayloadsForOrderDetail(
  o: OrderDetailRow,
  itemFilter?: Set<string>,
): KotFiredSocketPayload[] {
  const now = new Date();
  const tableNameOrMode = tableNameOrModeFromOrder(o);
  const byTicket = new Map<string, OrderDetailRow["items"]>();
  for (const it of o.items) {
    if (itemFilter && !itemFilter.has(it.id)) continue;
    const tid = it.kitchenTicketId;
    if (!tid) continue;
    const list = byTicket.get(tid) ?? [];
    list.push(it);
    byTicket.set(tid, list);
  }
  const out: KotFiredSocketPayload[] = [];
  for (const items of byTicket.values()) {
    if (!items.length) continue;
    const kt = items[0]!.kitchenTicket;
    if (!kt) continue;
    const receivedAt = kt.receivedAt ?? kt.createdAt;
    const maxSla = maxSlaMinsForOrderItems(items);
    out.push({
      orderId: o.id,
      tableNameOrMode,
      serviceMode: o.orderType,
      station: kt.station?.trim() ?? null,
      items: items.map((it) => ({
        orderItemId: it.id,
        name: it.menuItem.name,
        variantName: it.menuVariant?.name ?? null,
        addons: it.addons.map((a) => a.addonOption.name),
        quantity: it.quantity,
        notes: it.notes,
        course: it.course,
      })),
      createdAt: receivedAt.toISOString(),
      isUrgent: kotIsUrgent(receivedAt, maxSla, now),
    });
  }
  return out;
}
