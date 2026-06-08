import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
const map = {
    success: "bg-success/15 text-success",
    warning: "bg-warning/15 text-warning",
    danger: "bg-danger/15 text-danger",
    neutral: "bg-surface text-muted border border-border",
};
export function Badge({ variant = "neutral", className, icon: Icon, iconClassName, children, ...rest }) {
    return (_jsxs("span", { className: cn("inline-flex items-center rounded-md px-2 py-0.5 text-label font-medium", map[variant], className), ...rest, children: [Icon ? _jsx(Icon, { className: cn("h-3.5 w-3.5 shrink-0", iconClassName), strokeWidth: 1.75, "aria-hidden": true }) : null, Icon && children ? _jsx("span", { className: "ml-1 min-w-0", children: children }) : children] }));
}
