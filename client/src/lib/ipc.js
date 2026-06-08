import { IPC_BUFFER_CLEAR_FAILED, IPC_BUFFER_ENQUEUE, IPC_BUFFER_RETRY_FAILED, IPC_BUFFER_STATUS, IPC_CONNECTIVITY_GET, IPC_EVENT_CONNECTIVITY_OFFLINE, IPC_EVENT_CONNECTIVITY_ONLINE, IPC_EVENT_CONNECTIVITY_RECONNECTING, IPC_EVENT_CONNECTIVITY_SYNCED, IPC_EVENT_SYNC_CONFLICT, IPC_EVENT_SYNC_OPERATION_REPLAYED, IPC_EVENT_SYNC_SESSION_EXPIRED, IPC_EVENT_SYNC_STALLED, } from "@pos/shared";
export function isElectronIpcAvailable() {
    return typeof window !== "undefined" && window.electron != null;
}
function api() {
    return window.electron;
}
export async function ipcGetConnectivityState() {
    const res = await api()?.invoke(IPC_CONNECTIVITY_GET);
    return res;
}
export async function ipcGetBufferStatus() {
    const res = await api()?.invoke(IPC_BUFFER_STATUS);
    if (!res || typeof res !== "object")
        return null;
    const o = res;
    return {
        pendingCount: Number(o.pendingCount ?? 0),
        failedCount: Number(o.failedCount ?? 0),
        syncingCount: Number(o.syncingCount ?? 0),
        lastSyncedAt: typeof o.lastSyncedAt === "number" ? o.lastSyncedAt : null,
    };
}
export async function ipcBufferEnqueue(payload) {
    const res = await api()?.invoke(IPC_BUFFER_ENQUEUE, payload);
    return res ?? null;
}
export async function ipcBufferClearFailed() {
    const res = await api()?.invoke(IPC_BUFFER_CLEAR_FAILED);
    return res ?? null;
}
export async function ipcBufferRetryFailed() {
    const res = await api()?.invoke(IPC_BUFFER_RETRY_FAILED);
    return res ?? null;
}
export function ipcOnConnectivityOffline(handler) {
    const e = api();
    if (!e)
        return () => { };
    e.on(IPC_EVENT_CONNECTIVITY_OFFLINE, handler);
    return () => e.off(IPC_EVENT_CONNECTIVITY_OFFLINE, handler);
}
export function ipcOnConnectivityOnline(handler) {
    const e = api();
    if (!e)
        return () => { };
    e.on(IPC_EVENT_CONNECTIVITY_ONLINE, handler);
    return () => e.off(IPC_EVENT_CONNECTIVITY_ONLINE, handler);
}
export function ipcOnConnectivityReconnecting(handler) {
    const e = api();
    if (!e)
        return () => { };
    e.on(IPC_EVENT_CONNECTIVITY_RECONNECTING, handler);
    return () => e.off(IPC_EVENT_CONNECTIVITY_RECONNECTING, handler);
}
export function ipcOnConnectivitySynced(handler) {
    const e = api();
    if (!e)
        return () => { };
    e.on(IPC_EVENT_CONNECTIVITY_SYNCED, handler);
    return () => e.off(IPC_EVENT_CONNECTIVITY_SYNCED, handler);
}
export function ipcOnOperationReplayed(handler) {
    const e = api();
    if (!e)
        return () => { };
    const wrapped = (detail) => handler(detail);
    e.on(IPC_EVENT_SYNC_OPERATION_REPLAYED, wrapped);
    return () => e.off(IPC_EVENT_SYNC_OPERATION_REPLAYED, wrapped);
}
export function ipcOnSyncConflict(handler) {
    const e = api();
    if (!e)
        return () => { };
    const wrapped = (detail) => handler(detail);
    e.on(IPC_EVENT_SYNC_CONFLICT, wrapped);
    return () => e.off(IPC_EVENT_SYNC_CONFLICT, wrapped);
}
export function ipcOnSyncStalled(handler) {
    const e = api();
    if (!e)
        return () => { };
    e.on(IPC_EVENT_SYNC_STALLED, handler);
    return () => e.off(IPC_EVENT_SYNC_STALLED, handler);
}
export async function ipcOpenKitchenWindow() {
    await api()?.openKitchenWindow?.();
}
export function ipcOnSessionExpired(handler) {
    const e = api();
    if (!e)
        return () => { };
    e.on(IPC_EVENT_SYNC_SESSION_EXPIRED, handler);
    return () => e.off(IPC_EVENT_SYNC_SESSION_EXPIRED, handler);
}
