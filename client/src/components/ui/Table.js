import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext } from "react";
import { cn } from "../../lib/cn";
const ctx = createContext(null);
function useTableCtx() {
    const v = useContext(ctx);
    if (!v)
        throw new Error("Table components must be used inside Table");
    return v;
}
export function Table({ columnTemplate, children, className }) {
    return (_jsx(ctx.Provider, { value: { columnTemplate }, children: _jsx("div", { role: "table", className: cn("overflow-hidden rounded-xl border border-border bg-card", className), children: children }) }));
}
export function TableRow({ children, header, className, onClick }) {
    const { columnTemplate } = useTableCtx();
    return (_jsx("div", { role: "row", className: cn("grid border-b border-border last:border-b-0", header ? "bg-surface/80 text-label font-semibold uppercase tracking-wide text-muted" : "bg-card", onClick && !header ? "cursor-pointer hover:bg-surface/60" : null, className), style: { gridTemplateColumns: columnTemplate }, onClick: onClick, onKeyDown: onClick
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onClick();
                }
            }
            : undefined, tabIndex: onClick && !header ? 0 : undefined, children: children }));
}
export function TableCell({ children, className, colSpan, onClick, title, role, style }) {
    return (_jsx("div", { className: cn("px-3 py-2.5 text-body text-primary", className), onClick: onClick, title: title, role: role, style: {
            ...(colSpan != null && colSpan > 1 ? { gridColumn: `span ${colSpan}` } : {}),
            ...style,
        }, children: children }));
}
