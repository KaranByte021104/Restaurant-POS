import { api } from "./api";
import type { KotPrintData } from "../types/kotPrint";
import { renderKotToIframe } from "./printKot";

/**
 * Fetches KOT payload and prints via hidden iframe (Sprint 18).
 */
export async function printKot(kitchenOrderId: string): Promise<void> {
  const res = await api.get<KotPrintData>(`/kitchen/orders/${kitchenOrderId}/kot`);
  await renderKotToIframe(res.data);
}

export async function printKotWithData(data: KotPrintData, options?: { anyUrgent?: boolean }): Promise<void> {
  await renderKotToIframe(data, options);
}
