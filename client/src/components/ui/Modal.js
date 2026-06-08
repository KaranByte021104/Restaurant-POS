import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";
export function Modal({ open, title, children, footer, dismissible = true, onClose, className, zIndex = 320, }) {
    if (!open)
        return null;
    return createPortal(_jsxs("div", { className: "fixed inset-0 flex items-center justify-center p-4", style: { zIndex }, children: [_jsx("button", { type: "button", className: "absolute inset-0 bg-black/45", "aria-label": dismissible ? "Close dialog" : undefined, onClick: () => {
                    if (dismissible)
                        onClose?.();
                }, disabled: !dismissible }), _jsxs("div", { role: "dialog", "aria-modal": "true", className: cn("relative z-10 w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl", className), children: [title ? _jsx("h2", { className: "mb-4 text-title font-semibold text-primary", children: title }) : null, _jsx("div", { className: "text-body text-primary", children: children }), footer ? _jsx("div", { className: "mt-6 flex flex-wrap justify-end gap-2", children: footer }) : null] })] }), document.body);
}
