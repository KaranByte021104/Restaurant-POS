import { api } from "./api";
import { getApiErrorMessage } from "./apiErrors";
import { printKotWithData } from "./print";
import { getPrintSettings } from "./printSettings";
import { queryKeys } from "./queryKeys";
import { emitToast } from "./toastBus";
async function fetchOrderDetail(queryClient, orderId) {
    return queryClient.fetchQuery({
        queryKey: queryKeys.orders.detail(orderId),
        queryFn: async () => (await api.get(`/orders/${orderId}`)).data,
    });
}
/**
 * After a kitchen send, prints only tickets that did not exist in `ticketIdsBefore`.
 */
export async function autoPrintNewKitchenTickets(queryClient, orderId, ticketIdsBefore, enableKot) {
    if (!enableKot || !getPrintSettings().autoPrintKot)
        return;
    const detail = await fetchOrderDetail(queryClient, orderId);
    const newTickets = detail.kitchenTickets.filter((t) => !ticketIdsBefore.has(t.id));
    const stationFilter = getPrintSettings().kotStationFilter.trim();
    for (const t of newTickets) {
        try {
            const res = await api.get(`/kitchen/orders/${t.id}/kot`);
            if (stationFilter) {
                const have = (res.data.station ?? "Main").trim();
                if (have !== stationFilter)
                    continue;
            }
            await printKotWithData(res.data);
        }
        catch (e) {
            emitToast(getApiErrorMessage(e));
        }
    }
}
