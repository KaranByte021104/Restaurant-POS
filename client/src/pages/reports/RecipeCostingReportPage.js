import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { RECIPE_MARGIN_PCT_HIGH, RECIPE_MARGIN_PCT_LOW } from "../../constants/inventory";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { cn } from "../../lib/cn";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(140px,1.3fr) minmax(100px,1fr) minmax(88px,0.9fr) minmax(100px,1fr) 80px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(72px,0.8fr) 44px";
function marginPctClass(pct) {
    if (pct == null || Number.isNaN(pct))
        return "text-muted";
    if (pct >= RECIPE_MARGIN_PCT_HIGH)
        return "text-success";
    if (pct >= RECIPE_MARGIN_PCT_LOW)
        return "text-warning";
    return "text-danger";
}
function barFillForMargin(row) {
    const pct = row.margin;
    if (pct == null || Number.isNaN(pct))
        return reportChartPalette.muted;
    if (pct < RECIPE_MARGIN_PCT_LOW)
        return reportChartPalette.danger;
    if (pct < RECIPE_MARGIN_PCT_HIGH)
        return reportChartPalette.warning;
    return reportChartPalette.success;
}
export function RecipeCostingReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [exporting, setExporting] = useState(false);
    const [sortKey, setSortKey] = useState("marginPercent");
    const [sortDir, setSortDir] = useState("asc");
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.recipeCostingPeriod(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "rcp", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/recipe-costing", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const sortedItems = useMemo(() => {
        const rows = [...(q.data?.items ?? [])];
        const mul = sortDir === "asc" ? 1 : -1;
        return rows.sort((a, b) => {
            const av = a[sortKey];
            const bv = b[sortKey];
            if (av == null && bv == null)
                return 0;
            if (av == null)
                return 1;
            if (bv == null)
                return -1;
            if (typeof av === "number" && typeof bv === "number")
                return (av - bv) * mul;
            return String(av).localeCompare(String(bv)) * mul;
        });
    }, [q.data?.items, sortKey, sortDir]);
    const marginBarData = useMemo(() => {
        const rows = [...(q.data?.items ?? [])].sort((a, b) => {
            const am = a.marginPercent ?? -1;
            const bm = b.marginPercent ?? -1;
            return am - bm;
        });
        return rows.map((r) => ({
            name: r.name.length > 32 ? `${r.name.slice(0, 31)}…` : r.name,
            margin: r.marginPercent ?? 0,
            _full: r,
        }));
    }, [q.data?.items]);
    const toggleSort = (k) => {
        if (sortKey === k)
            setSortDir((d) => (d === "asc" ? "desc" : "asc"));
        else {
            setSortKey(k);
            setSortDir(k === "name" || k === "category" ? "asc" : "desc");
        }
    };
    const SortHead = ({ k, children }) => (_jsx(TableCell, { children: _jsxs("button", { type: "button", className: "inline-flex items-center gap-1 font-semibold hover:text-primary", onClick: () => toggleSort(k), children: [children, sortKey === k ?
                    sortDir === "asc" ?
                        _jsx(ArrowUp, { className: "h-3.5 w-3.5" })
                        : _jsx(ArrowDown, { className: "h-3.5 w-3.5" })
                    : null] }) }));
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/recipe-costing", `recipe-costing-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
        }
        catch (e) {
            emitToast(getApiErrorMessage(e));
        }
        finally {
            setExporting(false);
        }
    };
    const openRecipe = (menuItemId) => {
        const url = `${window.location.origin}/app/inventory/recipe-costing?item=${encodeURIComponent(menuItemId)}`;
        window.open(url, "_blank", "noopener,noreferrer");
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to view reports." });
    }
    const sum = q.data?.summary;
    const overallMargin = sum?.overallMarginPercent;
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Recipe costing", description: "Margin and cost for menu items with a BOM over the selected period.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: q.isLoading ?
                    _jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })
                    : q.isError || !sum ?
                        _jsx("p", { className: "text-body text-danger", children: "Could not load report." })
                        : _jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Total revenue (BOM items)", value: formatCurrency(sum.totalRevenue) }), _jsx(MetricCard, { label: "Total ingredient cost", value: formatCurrency(sum.totalIngredientCost) }), _jsx(MetricCard, { label: "Gross profit", value: formatCurrency(sum.grossProfit) }), _jsx(MetricCard, { label: "Overall margin %", value: overallMargin != null ? `${overallMargin.toFixed(1)}%` : "—", valueClassName: marginPctClass(overallMargin) })] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "mb-2 text-heading font-semibold text-primary", children: "Margin % by item (lowest first)" }), _jsx(ReportChart, { type: "barHorizontal", data: marginBarData, yKey: "name", xKey: "margin", fill: reportChartPalette.muted, getBarFill: barFillForMargin })] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(SortHead, { k: "name", children: "Item" }), _jsx(SortHead, { k: "category", children: "Category" }), _jsx(SortHead, { k: "sellingPrice", children: "Price" }), _jsx(SortHead, { k: "ingredientCostPerUnit", children: "Cost / unit" }), _jsx(SortHead, { k: "unitsSoldInPeriod", children: "Sold" }), _jsx(SortHead, { k: "totalRevenue", children: "Revenue" }), _jsx(SortHead, { k: "totalCostInPeriod", children: "Cost" }), _jsx(SortHead, { k: "grossProfit", children: "Profit" }), _jsx(SortHead, { k: "marginPercent", children: "Margin %" }), _jsx(TableCell, { className: "text-center" })] }), sortedItems.map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: r.name }), _jsx(TableCell, { className: "text-muted", children: r.category ?? "—" }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.sellingPrice) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.ingredientCostPerUnit) }), _jsx(TableCell, { className: "text-right", children: formatCompactInt(r.unitsSoldInPeriod) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.totalRevenue) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.totalCostInPeriod) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.grossProfit) }), _jsx(TableCell, { className: cn("text-right font-medium tabular-nums", marginPctClass(r.marginPercent)), children: r.marginPercent != null ? `${r.marginPercent.toFixed(1)}%` : "—" }), _jsx(TableCell, { className: "flex items-center justify-center px-1", children: _jsx(Button, { type: "button", variant: "ghost", size: "sm", className: "h-8 w-8 p-0", title: "View recipe", onClick: () => openRecipe(r.menuItemId), children: _jsx(ExternalLink, { className: "h-4 w-4", "aria-hidden": true }) }) })] }, r.menuItemId)))] }), _jsx("p", { className: "mt-3 text-label text-muted", children: "Ingredient costs are based on most recent batch unit cost and may not reflect current market prices." })] })] }) })] }));
}
