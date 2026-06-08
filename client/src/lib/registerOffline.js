import { emitToast } from "./toastBus";
import { ipcGetConnectivityState, ipcOnConnectivityOffline, ipcOnConnectivityOnline, ipcOnConnectivityReconnecting, ipcOnConnectivitySynced, ipcOnSessionExpired, ipcOnSyncConflict, ipcOnSyncStalled, isElectronIpcAvailable, } from "./ipc";
import { registerOfflineReconciliation } from "./offlineReconciliation";
import { useAuthStore } from "../stores/auth";
import { useConnectivityStore } from "../stores/connectivity";
import { browserAppPath, redirectAssignPath } from "./electronRouting";
export function registerOfflineRuntime(queryClient) {
    if (!isElectronIpcAvailable()) {
        useConnectivityStore.getState().setElectronMode(false);
        return () => { };
    }
    const store = useConnectivityStore.getState();
    store.setElectronMode(true);
    const revalidateOnlineData = () => {
        void queryClient.invalidateQueries({
            predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[0] !== "kitchen",
        });
    };
    let syncedFlashEnd = 0;
    let lastStalledToastAt = 0;
    void ipcGetConnectivityState().then((c) => {
        if (!c)
            return;
        useConnectivityStore.getState().setStatus(c);
        if (c === "online")
            revalidateOnlineData();
    });
    void store.refreshBufferStatusFromIpc();
    const unsubs = [
        ipcOnConnectivityOffline(() => {
            useConnectivityStore.getState().setStatus("offline");
        }),
        ipcOnConnectivityReconnecting(async () => {
            useConnectivityStore.getState().setStatus("reconnecting");
            await useConnectivityStore.getState().refreshBufferStatusFromIpc();
            const { pendingCount, syncingCount } = useConnectivityStore.getState();
            useConnectivityStore.getState().beginSyncWave(pendingCount + syncingCount);
        }),
        ipcOnConnectivitySynced(() => {
            const s = useConnectivityStore.getState();
            s.setStatus("synced");
            s.setQueueStats({
                pendingCount: 0,
                failedCount: s.failedCount,
                syncingCount: 0,
                lastSyncedAt: s.lastSyncedAt,
            });
            s.endSyncWave();
            void s.refreshBufferStatusFromIpc();
            revalidateOnlineData();
            syncedFlashEnd = Date.now() + 3000;
            window.setTimeout(() => {
                if (Date.now() >= syncedFlashEnd - 50) {
                    useConnectivityStore.getState().setStatus("online");
                }
            }, 3000);
        }),
        ipcOnConnectivityOnline(() => {
            if (Date.now() < syncedFlashEnd)
                return;
            useConnectivityStore.getState().setStatus("online");
            useConnectivityStore.getState().endSyncWave();
            void useConnectivityStore.getState().refreshBufferStatusFromIpc();
            revalidateOnlineData();
        }),
        ipcOnSyncConflict((d) => {
            useConnectivityStore.getState().addConflict({
                operationType: d.operationType,
                message: d.message,
                localId: d.localId,
            });
        }),
        ipcOnSyncStalled(() => {
            const now = Date.now();
            if (now - lastStalledToastAt < 30_000)
                return;
            lastStalledToastAt = now;
            emitToast("Sync is taking longer than expected. Will retry automatically.", "info");
        }),
        ipcOnSessionExpired(() => {
            emitToast("Session expired while offline. Please sign in again.", "error");
            useAuthStore.getState().clearAuth();
            if (!browserAppPath().startsWith("/login")) {
                redirectAssignPath("/login");
            }
        }),
    ];
    const stopReconcile = registerOfflineReconciliation(queryClient);
    const poll = window.setInterval(() => {
        const { status, isElectron } = useConnectivityStore.getState();
        if (isElectron && (status === "offline" || status === "reconnecting")) {
            void useConnectivityStore.getState().refreshBufferStatusFromIpc();
        }
    }, 5000);
    return () => {
        window.clearInterval(poll);
        stopReconcile();
        for (const u of unsubs)
            u();
    };
}
