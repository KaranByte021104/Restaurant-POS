import { api } from "./api";
import { renderKotToIframe } from "./printKot";
/**
 * Fetches KOT payload and prints via hidden iframe (Sprint 18).
 */
export async function printKot(kitchenOrderId) {
    const res = await api.get(`/kitchen/orders/${kitchenOrderId}/kot`);
    await renderKotToIframe(res.data);
}
export async function printKotWithData(data, options) {
    await renderKotToIframe(data, options);
}
