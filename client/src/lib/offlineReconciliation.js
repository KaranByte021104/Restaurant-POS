import { ipcOnOperationReplayed, isElectronIpcAvailable } from "./ipc";
import { useCartStore } from "../stores/cart";
import { useConnectivityStore } from "../stores/connectivity";
function deepReplaceLocalId(value, localId, serverId) {
    if (value === localId)
        return serverId;
    if (Array.isArray(value))
        return value.map((v) => deepReplaceLocalId(v, localId, serverId));
    if (value && typeof value === "object") {
        const o = value;
        const out = {};
        for (const [k, v] of Object.entries(o)) {
            out[k] = deepReplaceLocalId(v, localId, serverId);
        }
        return out;
    }
    return value;
}
/**
 * Surgically replaces `localId` with `serverId` in TanStack Query cache and cart `orderId`.
 */
export function reconcileLocalId(queryClient, localId, serverId) {
    if (localId === serverId)
        return;
    const cache = queryClient.getQueryCache();
    for (const query of cache.getAll()) {
        const data = query.state.data;
        if (data === undefined)
            continue;
        const next = deepReplaceLocalId(data, localId, serverId);
        if (next !== data) {
            queryClient.setQueryData(query.queryKey, next);
        }
    }
    const cart = useCartStore.getState();
    if (cart.orderId === localId) {
        useCartStore.setState({ orderId: serverId });
    }
}
export function registerOfflineReconciliation(queryClient) {
    if (!isElectronIpcAvailable())
        return () => { };
    return ipcOnOperationReplayed(({ localId, serverId }) => {
        reconcileLocalId(queryClient, localId, serverId);
        useConnectivityStore.getState().removePendingLocalId(localId);
    });
}
