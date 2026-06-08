import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Check, CloudOff, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useConnectivityStore } from "../stores/connectivity";
import { Badge } from "./ui/Badge";
import { cn } from "../lib/cn";
function Pill({ icon: Icon, label, onClick, className, iconClassName, }) {
    return (_jsx("button", { type: "button", onClick: onClick, className: cn("inline-flex max-w-full items-center rounded-md border-0 bg-transparent p-0", onClick && "cursor-pointer"), children: _jsx(Badge, { icon: Icon, className: cn("gap-1", className), iconClassName: iconClassName, children: label }) }));
}
export function ConnectivityIndicator() {
    const isElectron = useConnectivityStore((s) => s.isElectron);
    const status = useConnectivityStore((s) => s.status);
    const pendingCount = useConnectivityStore((s) => s.pendingCount);
    const [popoverOpen, setPopoverOpen] = useState(false);
    const popRef = useRef(null);
    useEffect(() => {
        if (!popoverOpen)
            return;
        const close = (e) => {
            if (popRef.current && !popRef.current.contains(e.target))
                setPopoverOpen(false);
        };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, [popoverOpen]);
    if (!isElectron)
        return null;
    if (status === "online")
        return null;
    if (status === "synced") {
        return (_jsx(Badge, { icon: Check, variant: "success", className: "gap-1", iconClassName: "text-success", children: "Synced" }));
    }
    if (status === "reconnecting") {
        const n = Math.max(0, pendingCount);
        return (_jsx(Pill, { icon: Loader2, label: `Syncing ${n} operation${n === 1 ? "" : "s"}…`, className: "border border-accent/30 bg-accent/10 text-accent", iconClassName: "h-3.5 w-3.5 animate-spin text-accent" }));
    }
    /* offline */
    return (_jsxs("div", { className: "relative shrink-0", ref: popRef, children: [_jsx(Pill, { icon: CloudOff, label: "Offline", onClick: () => setPopoverOpen((o) => !o), className: "border border-warning/40 bg-warning/15 text-warning", iconClassName: "text-warning" }), popoverOpen ? (_jsxs("div", { className: "absolute left-0 top-full z-[160] mt-2 w-72 rounded-xl border border-border bg-card p-4 shadow-soft", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "No connection to server" }), _jsx("p", { className: "mt-2 text-body text-muted", children: pendingCount === 0
                            ? "No operations are queued yet."
                            : `${pendingCount} operation${pendingCount === 1 ? "" : "s"} pending` }), _jsx("p", { className: "mt-2 text-label text-muted", children: "Operations are saved locally and will sync when connection is restored." })] })) : null] }));
}
