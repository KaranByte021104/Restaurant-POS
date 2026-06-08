import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { formatDistanceToNow, parseISO } from "date-fns";
import { cn } from "../../lib/cn";
import { TABLE_STATUS_STYLES } from "../../constants/tableStatus";
/** Bottom row: time or "—" on the left, item count or status label on the right — same on floor plan and editor. */
export function TableTileStatusRow({ table, className, statusOverride, layout = "default" }) {
    const status = statusOverride ?? table.status;
    const st = TABLE_STATUS_STYLES[status];
    const ao = table.activeOrder;
    const showOrderMeta = Boolean(ao && status === "occupied");
    const timeLine = showOrderMeta ? formatDistanceToNow(parseISO(ao.createdAt), { addSuffix: false }) : "—";
    const metaLine = showOrderMeta ? `${ao.itemCount} items` : st.label;
    if (layout === "circle") {
        return (_jsxs("div", { className: cn("mt-1 flex w-full max-w-full flex-col items-center justify-center gap-0.5 text-center text-[10px] leading-tight text-muted", className), children: [_jsx("span", { className: "w-full truncate px-0.5", children: timeLine }), _jsx("span", { className: "w-full truncate px-0.5 font-medium text-primary/90", children: metaLine })] }));
    }
    return (_jsxs("div", { className: cn("mt-auto flex w-full items-end justify-between gap-1.5 pt-2 text-[11px] leading-tight text-muted", className), children: [_jsx("span", { className: "min-w-0 truncate", children: timeLine }), _jsx("span", { className: "shrink-0 text-right", children: metaLine })] }));
}
