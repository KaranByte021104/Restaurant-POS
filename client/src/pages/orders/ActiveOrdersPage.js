import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Bike, ChevronDown, ChevronRight, ShoppingBag, Table } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Spinner } from "../../components/ui/Spinner";
import { usePermissionsQuery } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { sortActiveOrdersAsc } from "../../lib/orderActiveRow";
import { queryKeys } from "../../lib/queryKeys";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
function statusLabel(status) {
    return status.replace(/_/g, " ");
}
function serviceIcon(mode) {
    if (mode === "dine_in")
        return Table;
    if (mode === "takeaway")
        return ShoppingBag;
    return Bike;
}
function rowContextLabel(row) {
    if (row.serviceMode === "dine_in")
        return row.tableName ?? "Table";
    if (row.serviceMode === "takeaway")
        return "Takeaway";
    return "Delivery";
}
function badgeVariant(status) {
    if (status === "ready" || status === "served")
        return "success";
    if (status === "preparing" || status === "sent_to_kitchen")
        return "warning";
    return "neutral";
}
/** Matches server `FINALISABLE_STATUSES` — orders that can open the billing screen. */
function canBillFromActiveList(status) {
    return (status === "sent_to_kitchen" ||
        status === "preparing" ||
        status === "ready" ||
        status === "served");
}
export function ActiveOrdersPage() {
    const navigate = useNavigate();
    const outletId = useEffectiveOutletId();
    const permQ = usePermissionsQuery();
    const canTakeOrders = permQ.role === "owner" || (permQ.isSuccess && permQ.check("canTakeOrders"));
    const [activeOpen, setActiveOpen] = useState(true);
    const [holdOpen, setHoldOpen] = useState(true);
    const activeQuery = useQuery({
        queryKey: outletId ? queryKeys.orders.active(outletId) : ["orders", "active", "none"],
        queryFn: async () => {
            const res = await api.get("/orders/active");
            return sortActiveOrdersAsc(res.data);
        },
        enabled: Boolean(outletId && canTakeOrders),
    });
    const { onHold, active } = useMemo(() => {
        const rows = activeQuery.data ?? [];
        return {
            onHold: rows.filter((r) => r.isOnHold),
            active: rows.filter((r) => !r.isOnHold),
        };
    }, [activeQuery.data]);
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to continue." });
    }
    if (permQ.isPending) {
        return (_jsxs("div", { className: "flex items-center gap-2 text-body text-muted", children: [_jsx(Spinner, { className: "h-5 w-5" }), "Checking permissions\u2026"] }));
    }
    if (permQ.isError) {
        return _jsx("p", { className: "text-body text-danger", children: "Could not load permissions. Try refreshing the page." });
    }
    if (!canTakeOrders) {
        return _jsx("p", { className: "text-body text-muted", children: "You don't have permission to view active orders." });
    }
    const renderCard = (row) => {
        const Icon = serviceIcon(row.serviceMode);
        const showBill = canBillFromActiveList(row.status);
        return (_jsxs("div", { className: "flex w-full items-stretch gap-2 rounded-xl border border-border bg-card p-3 transition-colors hover:border-accent/40 sm:p-4", children: [_jsxs("button", { type: "button", onClick: () => navigate(`/app/orders/${row.id}`), className: "flex min-w-0 flex-1 gap-3 text-left", children: [_jsx("div", { className: "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-muted", children: _jsx(Icon, { className: "h-5 w-5", strokeWidth: 1.75, "aria-hidden": true }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "font-semibold text-primary", children: rowContextLabel(row) }), _jsx(Badge, { variant: badgeVariant(row.status), children: statusLabel(row.status) }), row.isOnHold ? (_jsx(Badge, { variant: "warning", className: "uppercase", children: "Hold" })) : null] }), _jsxs("p", { className: "mt-1 text-label text-muted", children: ["#", row.invoiceNumber, " \u00B7 ", row.itemCount, " items \u00B7 ", row.totalAmount.toFixed(2), " \u00B7", " ", row.staffName ?? "—", " \u00B7 ", formatDistanceToNow(parseISO(row.createdAt), { addSuffix: true })] })] })] }), showBill ? (_jsx(Button, { type: "button", size: "sm", variant: "primary", className: "shrink-0 self-center", onClick: () => navigate(`/app/orders/${row.id}/bill`), children: "Bill" })) : null] }, row.id));
    };
    return (_jsxs("div", { className: "w-full space-y-4", children: [_jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Active orders" }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => navigate("/app/orders"), children: "Floor plan" })] }), activeQuery.isLoading ? (_jsx("div", { className: "flex justify-center py-8", children: _jsx(Spinner, {}) })) : activeQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: "Could not load active orders." })) : (_jsxs(_Fragment, { children: [_jsxs("section", { children: [_jsxs("button", { type: "button", className: "mb-2 flex w-full items-center gap-2 text-left text-heading font-semibold text-primary", onClick: () => setActiveOpen((o) => !o), children: [activeOpen ? (_jsx(ChevronDown, { className: "h-5 w-5", strokeWidth: 1.75 })) : (_jsx(ChevronRight, { className: "h-5 w-5", strokeWidth: 1.75 })), "Active orders", _jsx(Badge, { variant: "neutral", children: active.length })] }), activeOpen ? (_jsx("div", { className: "space-y-2", children: active.length ? active.map(renderCard) : _jsx("p", { className: "text-body text-muted", children: "No active orders." }) })) : null] }), _jsxs("section", { children: [_jsxs("button", { type: "button", className: "mb-2 flex w-full items-center gap-2 text-left text-heading font-semibold text-primary", onClick: () => setHoldOpen((o) => !o), children: [holdOpen ? (_jsx(ChevronDown, { className: "h-5 w-5", strokeWidth: 1.75 })) : (_jsx(ChevronRight, { className: "h-5 w-5", strokeWidth: 1.75 })), "On hold", _jsx(Badge, { variant: "neutral", children: onHold.length })] }), holdOpen ? (_jsx("div", { className: "space-y-2", children: onHold.length ? onHold.map(renderCard) : _jsx("p", { className: "text-body text-muted", children: "None" }) })) : null] })] }))] }));
}
