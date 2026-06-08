import { jsx as _jsx } from "react/jsx-runtime";
import { useConnectivityStore } from "../stores/connectivity";
export function SyncProgressBar() {
    const show = useConnectivityStore((s) => s.isElectron && s.status === "reconnecting");
    const pending = useConnectivityStore((s) => s.pendingCount);
    const total = useConnectivityStore((s) => s.syncWaveTotal);
    if (!show || !total || total <= 0)
        return null;
    const done = Math.max(0, Math.min(1, (total - pending) / total));
    return (_jsx("div", { className: "pointer-events-none fixed left-0 right-0 top-0 z-[9999] h-[4px] bg-border/60", "aria-hidden": true, children: _jsx("div", { className: "h-[4px] bg-accent transition-[width] duration-300 ease-out", style: { width: `${done * 100}%` } }) }));
}
