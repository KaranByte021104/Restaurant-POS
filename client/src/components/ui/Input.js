import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { forwardRef } from "react";
import { cn } from "../../lib/cn";
export const Input = forwardRef(function Input({ label, error, hint, className, id, ...rest }, ref) {
    const inputId = id ?? rest.name;
    return (_jsxs("div", { className: cn("flex flex-col gap-1", className), children: [label ? (_jsx("label", { htmlFor: inputId, className: "text-label uppercase tracking-wide text-muted", children: label })) : null, _jsx("input", { ref: ref, id: inputId, className: cn("h-9 w-full rounded-lg border bg-card px-3 text-body text-primary shadow-none outline-none transition-shadow placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent", error ? "border-danger" : "border-border"), ...rest }), hint && !error ? _jsx("p", { className: "text-label text-muted", children: hint }) : null, error ? _jsx("p", { className: "text-label text-danger", children: error }) : null] }));
});
