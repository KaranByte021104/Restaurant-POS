import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
export function Spinner({ className, size = "sm" }) {
    return (_jsx("span", { className: cn("inline-block animate-spin rounded-full border-2 border-border border-t-accent", size === "sm" ? "h-4 w-4" : "h-5 w-5", className), "aria-hidden": true }));
}
