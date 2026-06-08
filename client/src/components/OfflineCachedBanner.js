import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from "../lib/cn";
import { useConnectivityStore } from "../stores/connectivity";
const MESSAGES = {
    cached: "Showing cached data — connect to server to see live results.",
    settings: "Connect to the server to save settings. Submit actions are disabled while offline.",
};
export function OfflineCachedBanner({ className, variant = "cached", }) {
    const show = useConnectivityStore((s) => s.isElectron && s.status === "offline");
    if (!show)
        return null;
    return (_jsx("div", { role: "status", className: cn("mb-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-2 text-body text-primary", className), children: MESSAGES[variant] }));
}
