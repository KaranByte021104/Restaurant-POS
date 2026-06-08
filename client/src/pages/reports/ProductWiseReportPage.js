import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(140px,1.4fr) minmax(100px,1fr) 80px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr)";
function truncate(s, n) {
    return s.length <= n ? s : `${s.slice(0, n - 1)}…`;
}
export function ProductWiseReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [view, setView] = useState("item");
    const [slowOnly, setSlowOnly] = useState(false);
    const [sortKey, setSortKey] = useState("quantitySold");
    const [sortDir, setSortDir] = useState("desc");
    const [exporting, setExporting] = useState(false);
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.productWise(outletId, apiParams.dateFrom, apiParams.dateTo, "quantity") : ["r", "pw", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/product-wise", {
                params: { ...apiParams, sortBy: "quantity" },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const slowIds = useMemo(() => new Set((q.data?.slowItems ?? []).map((s) => s.menuItemId)), [q.data]);
    const baseRows = useMemo(() => {
        if (!q.data)
            return [];
        if (view === "category") {
            return q.data.byCategory.map((c) => ({
                menuItemId: c.categoryName,
                itemName: c.categoryName,
                categoryName: "—",
                quantitySold: c.quantitySold,
                grossRevenue: c.grossRevenue,
                discountGiven: c.discountGiven,
                netRevenue: c.netRevenue,
                averageSellingPrice: c.averageSellingPrice,
            }));
        }
        let rows = q.data.byItem;
        if (slowOnly)
            rows = rows.filter((r) => slowIds.has(r.menuItemId));
        return rows;
    }, [q.data, view, slowOnly, slowIds]);
    const sortedRows = useMemo(() => {
        const mul = sortDir === "asc" ? 1 : -1;
        return [...baseRows].sort((a, b) => {
            const av = a[sortKey];
            const bv = b[sortKey];
            if (typeof av === "number" && typeof bv === "number")
                return (av - bv) * mul;
            return String(av).localeCompare(String(bv)) * mul;
        });
    }, [baseRows, sortKey, sortDir]);
    const barData = useMemo(() => (q.data?.topItems ?? []).map((t) => ({
        name: truncate(t.itemName, 28),
        qty: t.quantitySold,
    })), [q.data]);
    const toggleSort = (k) => {
        if (sortKey === k)
            setSortDir((d) => (d === "asc" ? "desc" : "asc"));
        else {
            setSortKey(k);
            setSortDir(k === "itemName" || k === "categoryName" ? "asc" : "desc");
        }
    };
    const SortHead = ({ k, children }) => (_jsx(TableCell, { children: _jsxs("button", { type: "button", className: "inline-flex items-center gap-1 font-semibold hover:text-primary", onClick: () => toggleSort(k), children: [children, sortKey === k ? sortDir === "asc" ? _jsx(ArrowUp, { className: "h-3.5 w-3.5" }) : _jsx(ArrowDown, { className: "h-3.5 w-3.5" }) : null] }) }));
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/product-wise", `product-wise-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, { ...apiParams, sortBy: "quantity" });
        }
        catch (e) {
            emitToast(getApiErrorMessage(e));
        }
        finally {
            setExporting(false);
        }
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to view reports." });
    }
    const d = q.data;
    const totalQty = d?.byItem.reduce((s, r) => s + r.quantitySold, 0) ?? 0;
    const gross = d?.byItem.reduce((s, r) => s + r.grossRevenue, 0) ?? 0;
    const net = d?.byItem.reduce((s, r) => s + r.netRevenue, 0) ?? 0;
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Product-wise sales", description: d?.meta?.csvNote ?? "Sales by menu item and category.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: q.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : q.isError ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Items sold (qty)", value: formatCompactInt(totalQty) }), _jsx(MetricCard, { label: "Gross revenue", value: formatCurrency(gross) }), _jsx(MetricCard, { label: "Net revenue", value: formatCurrency(net) }), _jsx(MetricCard, { label: "Slow-moving items", value: formatCompactInt(d?.slowItems?.length ?? 0) })] }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: view === "item" ? "primary" : "secondary", onClick: () => setView("item"), children: "By item" }), _jsx(Button, { type: "button", size: "sm", variant: view === "category" ? "primary" : "secondary", onClick: () => setView("category"), children: "By category" }), view === "item" ? (_jsx(Button, { type: "button", size: "sm", variant: slowOnly ? "primary" : "secondary", onClick: () => setSlowOnly((v) => !v), children: "Slow movers" })) : null] }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsx(ReportChart, { type: "barHorizontal", data: barData, yKey: "name", xKey: "qty", fill: reportChartPalette.accent }) }), _jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(SortHead, { k: "itemName", children: view === "category" ? "Category" : "Item" }), _jsx(SortHead, { k: "categoryName", children: "Category" }), _jsx(SortHead, { k: "quantitySold", children: "Qty" }), _jsx(SortHead, { k: "grossRevenue", children: "Gross" }), _jsx(SortHead, { k: "discountGiven", children: "Discount" }), _jsx(SortHead, { k: "netRevenue", children: "Net" }), _jsx(SortHead, { k: "averageSellingPrice", children: "Avg price" })] }), sortedRows.map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "font-medium", children: r.itemName }), _jsx(TableCell, { className: "text-muted", children: r.categoryName }), _jsx(TableCell, { className: "tabular-nums", children: r.quantitySold }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.grossRevenue) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.discountGiven) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.netRevenue) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.averageSellingPrice) })] }, r.menuItemId)))] })] })) })] }));
}
