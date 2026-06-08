import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
export function FileField({ label, hint, error, accept = "image/*", className, onFile }) {
    return (_jsxs("div", { className: cn("flex flex-col gap-1", className), children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: label }), _jsx("input", { type: "file", accept: accept, className: "text-body text-primary file:mr-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1", onChange: (e) => onFile(e.target.files?.[0] ?? null) }), hint ? _jsx("p", { className: "text-label text-muted", children: hint }) : null, error ? _jsx("p", { className: "text-label text-danger", children: error }) : null] }));
}
