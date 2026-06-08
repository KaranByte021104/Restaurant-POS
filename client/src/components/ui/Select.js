import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { forwardRef } from "react";
import { cn } from "../../lib/cn";
export const Select = forwardRef(function Select({ label, error, className, id, children, ...rest }, ref) {
    const sid = id ?? rest.name;
    return (_jsxs("div", { className: cn("flex flex-col gap-1", className), children: [label ? (_jsx("label", { htmlFor: sid, className: "text-label uppercase tracking-wide text-muted", children: label })) : null, _jsx("select", { ref: ref, id: sid, className: cn("h-9 w-full rounded-lg border bg-card px-3 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent", error ? "border-danger" : "border-border"), ...rest, children: children }), error ? _jsx("p", { className: "text-label text-danger", children: error }) : null] }));
});
