import type { QueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { getApiErrorMessage } from "./apiErrors";
import { printKotWithData } from "./print";
import { getPrintSettings } from "./printSettings";
import { queryKeys } from "./queryKeys";
import { emitToast } from "./toastBus";
import type { OrderDetailResponse } from "../types/orders";
import type { KotPrintData } from "../types/kotPrint";

async function fetchOrderDetail(queryClient: QueryClient, orderId: string): Promise<OrderDetailResponse> {
  return queryClient.fetchQuery({
    queryKey: queryKeys.orders.detail(orderId),
    queryFn: async () => (await api.get<OrderDetailResponse>(`/orders/${orderId}`)).data,
  });
}

/**
 * After a kitchen send, prints only tickets that did not exist in `ticketIdsBefore`.
 */
export async function autoPrintNewKitchenTickets(
  queryClient: QueryClient,
  orderId: string,
  ticketIdsBefore: Set<string>,
  enableKot: boolean,
): Promise<void> {
  if (!enableKot || !getPrintSettings().autoPrintKot) return;

  const detail = await fetchOrderDetail(queryClient, orderId);
  const newTickets = detail.kitchenTickets.filter((t) => !ticketIdsBefore.has(t.id));
  const stationFilter = getPrintSettings().kotStationFilter.trim();

  for (const t of newTickets) {
    try {
      const res = await api.get<KotPrintData>(`/kitchen/orders/${t.id}/kot`);
      if (stationFilter) {
        const have = (res.data.station ?? "Main").trim();
        if (have !== stationFilter) continue;
      }
      await printKotWithData(res.data);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  }
}
