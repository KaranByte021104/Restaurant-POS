import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
export function Card({ className, ...rest }) {
    return (_jsx("div", { className: cn("rounded-xl border border-border bg-card p-6 shadow-soft", className), ...rest }));
}
