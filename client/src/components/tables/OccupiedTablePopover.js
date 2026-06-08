import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { formatDistanceToNow, parseISO } from "date-fns";
import { useEffect, useRef } from "react";
import { Button } from "../ui/Button";
export function OccupiedTablePopover({ table, anchorEl, onClose, onTransfer, onViewOrder }) {
    const popRef = useRef(null);
    useEffect(() => {
        const onDoc = (e) => {
            const t = e.target;
            if (popRef.current?.contains(t))
                return;
            if (anchorEl?.contains(t))
                return;
            onClose();
        };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, [anchorEl, onClose]);
    const ao = table.activeOrder;
    if (!ao)
        return null;
    const rect = anchorEl?.getBoundingClientRect();
    const top = rect ? rect.bottom + 8 : 0;
    const left = rect ? Math.min(rect.left, window.innerWidth - 280) : 0;
    return (_jsxs("div", { ref: popRef, className: "fixed z-[160] w-72 rounded-xl border border-border bg-card p-4 shadow-xl", style: { top, left: Math.max(8, left) }, role: "dialog", children: [_jsx("p", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: table.tableName }), _jsxs("p", { className: "mt-1 text-body text-primary", children: [ao.itemCount, " items \u00B7 \u20B9", ao.totalAmount.toFixed(2)] }), _jsxs("p", { className: "mt-1 text-label text-muted", children: [formatDistanceToNow(parseISO(ao.createdAt), { addSuffix: true }), ao.staffName ? ` · ${ao.staffName}` : ""] }), _jsxs("div", { className: "mt-4 flex flex-col gap-2", children: [_jsx(Button, { type: "button", size: "sm", className: "w-full", variant: "secondary", onClick: onViewOrder, children: "View order" }), _jsx(Button, { type: "button", size: "sm", className: "w-full", onClick: onTransfer, children: "Transfer table" })] })] }));
}
