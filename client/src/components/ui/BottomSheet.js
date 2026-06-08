import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "./Button";
export function BottomSheet({ isOpen, onClose, title, children, className }) {
    useEffect(() => {
        if (!isOpen)
            return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = prev;
        };
    }, [isOpen]);
    return createPortal(_jsxs("div", { className: cn("pointer-events-none fixed inset-0 z-[290] flex flex-col justify-end", isOpen ? "pointer-events-auto" : ""), "aria-hidden": !isOpen, children: [_jsx("div", { className: cn("absolute inset-0 bg-black/40 transition-opacity duration-200", isOpen ? "opacity-100" : "opacity-0"), onClick: isOpen ? onClose : undefined }), _jsxs("div", { className: cn("relative flex max-h-[min(92dvh,720px)] w-full flex-col rounded-t-2xl border border-border bg-card shadow-xl transition-transform duration-300 ease-out", isOpen ? "translate-y-0" : "translate-y-full", className), children: [_jsxs("header", { className: "flex shrink-0 items-center justify-between border-b border-border px-4 py-3", children: [_jsx("h2", { className: "text-heading font-semibold text-primary", children: title }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: onClose, "aria-label": "Close", children: _jsx(X, { className: "h-4 w-4", strokeWidth: 1.75 }) })] }), _jsx("div", { className: "min-h-0 flex-1 overflow-y-auto px-4 py-3", children: children })] })] }), document.body);
}
