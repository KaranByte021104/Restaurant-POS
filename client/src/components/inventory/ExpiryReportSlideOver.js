import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { Link } from "react-router-dom";
import { SlideOver } from "../ui/SlideOver";
import { Spinner } from "../ui/Spinner";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { cn } from "../../lib/cn";
function batchRowTone(expiryDate, now, alertDaysByItem, inventoryItemId) {
    const exp = parseISO(expiryDate);
    if (exp < now)
        return "danger";
    const days = differenceInCalendarDays(exp, now);
    const alertDays = alertDaysByItem.get(inventoryItemId) ?? 7;
    if (days <= alertDays)
        return "warning";
    return "neutral";
}
export function ExpiryReportSlideOver({ outletId, isOpen, onClose }) {
    const reportQuery = useQuery({
        queryKey: queryKeys.inventory.expiryReport(outletId),
        queryFn: async () => {
            const res = await api.get("/inventory/expiry-report");
            return res.data;
        },
        enabled: Boolean(isOpen && outletId),
    });
    const itemsQuery = useQuery({
        queryKey: queryKeys.inventory.items(outletId),
        queryFn: async () => {
            const res = await api.get("/inventory/items");
            return res.data;
        },
        enabled: Boolean(isOpen && outletId),
    });
    const alertDaysByItem = new Map((itemsQuery.data ?? []).map((i) => [i.id, i.expiryAlertDays]));
    const now = new Date();
    return (_jsx(SlideOver, { isOpen: isOpen, onClose: onClose, title: "Expiry report (30 days)", className: "max-w-2xl", children: reportQuery.isLoading || itemsQuery.isLoading ? (_jsx(Spinner, {})) : reportQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(reportQuery.error) })) : (_jsxs("div", { className: "space-y-6", children: [_jsxs("p", { className: "text-body text-muted", children: ["Batches expiring within ", reportQuery.data?.horizonDays ?? 30, " days of", " ", reportQuery.data?.asOf ? format(parseISO(reportQuery.data.asOf), "dd MMM yyyy HH:mm") : "—", "."] }), (reportQuery.data?.items?.length ?? 0) === 0 ? (_jsx("p", { className: "text-body text-muted", children: "No batches in the expiry window." })) : (reportQuery.data.items.map((grp) => (_jsxs("section", { className: "rounded-xl border border-border bg-surface/40 p-4", children: [_jsxs("header", { className: "mb-3 flex flex-wrap items-baseline justify-between gap-2", children: [_jsx("h3", { className: "text-body font-semibold text-primary", children: grp.itemName }), _jsxs("span", { className: "text-label text-muted", children: ["Qty at risk: ", _jsx("span", { className: "font-medium text-primary", children: grp.quantityAtRisk }), " · ", "Exposure:", " ", _jsx("span", { className: "font-medium text-primary", children: formatCurrency(grp.estimatedCostExposure) })] })] }), _jsx("ul", { className: "space-y-2", children: grp.batches.map((b) => {
                                const tone = batchRowTone(b.expiryDate, now, alertDaysByItem, grp.inventoryItemId);
                                const expired = parseISO(b.expiryDate) < now;
                                return (_jsxs("li", { className: "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-body", children: [_jsxs("div", { children: [_jsx("span", { className: cn("font-medium", tone === "danger" && "text-danger", tone === "warning" && "text-warning", tone === "neutral" && "text-primary"), children: format(parseISO(b.expiryDate), "dd MMM yyyy") }), _jsxs("span", { className: "ml-2 text-muted", children: ["Qty ", b.quantityRemaining, " \u00B7 ", formatCurrency(b.unitCost), " \u2192", " ", formatCurrency(b.lineExposure)] })] }), expired ? (_jsx(Link, { to: "/app/inventory/wastage", state: {
                                                wastagePrefill: {
                                                    inventoryItemId: grp.inventoryItemId,
                                                    quantity: b.quantityRemaining,
                                                },
                                            }, className: "text-label font-medium text-accent underline-offset-2 hover:underline", children: "Log wastage" })) : null] }, b.batchId));
                            }) })] }, grp.inventoryItemId))))] })) }));
}
