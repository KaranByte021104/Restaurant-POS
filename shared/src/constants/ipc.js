/** Electron IPC invoke channels (renderer → main). */
export const IPC_BUFFER_ENQUEUE = "buffer:enqueue";
export const IPC_BUFFER_STATUS = "buffer:status";
export const IPC_BUFFER_CLEAR_FAILED = "buffer:clear-failed";
export const IPC_BUFFER_RETRY_FAILED = "buffer:retry-failed";
/** Renderer asks main for current connectivity (avoids missing early IPC events). */
export const IPC_CONNECTIVITY_GET = "connectivity:get";
/** Sprint 21 — terminal config & shell helpers (sync invoke where noted in desktop preload). */
export const IPC_CONFIG_GET_SYNC = "app:config-get-sync";
export const IPC_CONFIG_SAVE = "app:config-save";
export const IPC_CONFIG_RECONFIGURE = "app:config-reconfigure";
export const IPC_APP_GET_VERSION_SYNC = "app:get-version-sync";
export const IPC_APP_OPEN_EXTERNAL = "app:open-external";
export const IPC_APP_GET_SERVER_STATUS_SYNC = "app:get-server-status-sync";
export const IPC_APP_GET_DEVICE_FINGERPRINT_SYNC = "app:get-device-fingerprint-sync";
export const IPC_APP_OPEN_KITCHEN_WINDOW = "app:open-kitchen-window";
/** Main → renderer events (connectivity + sync). */
export const IPC_EVENT_CONNECTIVITY_ONLINE = "connectivity:online";
export const IPC_EVENT_CONNECTIVITY_OFFLINE = "connectivity:offline";
export const IPC_EVENT_CONNECTIVITY_RECONNECTING = "connectivity:reconnecting";
export const IPC_EVENT_CONNECTIVITY_SYNCED = "connectivity:synced";
export const IPC_EVENT_SYNC_OPERATION_REPLAYED = "sync:operation_replayed";
export const IPC_EVENT_SYNC_CONFLICT = "sync:conflict";
export const IPC_EVENT_SYNC_STALLED = "sync:stalled";
export const IPC_EVENT_SYNC_SESSION_EXPIRED = "sync:session_expired";
/** Header key stored in serialised headers JSON (stripped before replay to API). */
export const OFFLINE_REFRESH_HEADER = "X-Pos-Refresh-Token";
