import { create } from "zustand";
import { ipcGetBufferStatus } from "../lib/ipc";
export const useConnectivityStore = create((set, get) => ({
    isElectron: false,
    status: "online",
    pendingCount: 0,
    failedCount: 0,
    syncingCount: 0,
    lastSyncedAt: null,
    conflicts: [],
    pendingLocalIds: new Set(),
    syncWaveTotal: null,
    setElectronMode: (isElectron) => set({
        isElectron,
        status: isElectron ? get().status : "online",
        syncWaveTotal: isElectron ? get().syncWaveTotal : null,
    }),
    setStatus: (status) => set({ status }),
    setQueueStats: (p) => set({
        pendingCount: p.pendingCount,
        failedCount: p.failedCount,
        syncingCount: p.syncingCount,
        lastSyncedAt: p.lastSyncedAt,
    }),
    addConflict: (c) => set((s) => ({
        conflicts: [
            ...s.conflicts,
            {
                operationType: c.operationType,
                message: c.message,
                localId: c.localId,
                queuedAt: c.queuedAt ?? Date.now(),
            },
        ],
    })),
    clearConflicts: () => set({ conflicts: [] }),
    addPendingLocalId: (id) => set((s) => {
        const next = new Set(s.pendingLocalIds);
        next.add(id);
        return { pendingLocalIds: next };
    }),
    removePendingLocalId: (id) => set((s) => {
        const next = new Set(s.pendingLocalIds);
        next.delete(id);
        return { pendingLocalIds: next };
    }),
    beginSyncWave: (total) => set({ syncWaveTotal: Math.max(0, total) }),
    endSyncWave: () => set({ syncWaveTotal: null }),
    /** Treat reconnecting as offline for API fallback/queueing to avoid network spam. */
    isOffline: () => {
        const s = get().status;
        return s === "offline" || s === "reconnecting";
    },
    refreshBufferStatusFromIpc: async () => {
        try {
            const s = await ipcGetBufferStatus();
            if (!s)
                return;
            set({
                pendingCount: s.pendingCount,
                failedCount: s.failedCount,
                syncingCount: s.syncingCount,
                lastSyncedAt: s.lastSyncedAt,
            });
        }
        catch {
            /* ignore */
        }
    },
}));
