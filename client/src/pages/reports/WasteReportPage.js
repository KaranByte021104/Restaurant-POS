import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useNavigate } from "react-router-dom";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart } from "../../components/reports/ReportChart";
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
const ITEM_COLS = "minmax(140px,1.4fr) 72px minmax(72px,0.9fr) minmax(88px,1fr) 88px";
const DESTRUCTIVE_FILL = "hsl(var(--danger))";
export function WasteReportPage() {
    const navigate = useNavigate();
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [exporting, setExporting] = useState(false);
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.waste(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "waste", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/waste", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const barTop = useMemo(() => {
        const rows = [...(q.data?.byItem ?? [])].sort((a, b) => b.wastedValue - a.wastedValue).slice(0, 10);
        return rows.map((r) => ({ name: r.itemName, value: r.wastedValue }));
    }, [q.data?.byItem]);
    const lineByDay = useMemo(() => {
        const days = q.data?.byDay ?? [];
        const vals = days.map((d) => d.totalValue);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        const threshold = avg * 2;
        return {
            data: days.map((d) => ({
                date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
                value: d.totalValue,
                _raw: d.totalValue,
                _spike: threshold > 0 && d.totalValue > threshold,
            })),
            highlightDot: (row) => Boolean(row._spike),
        };
    }, [q.data?.byDay]);
    const mostWasted = q.data?.byItem?.[0];
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/waste", `waste-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    const sum = q.data?.summary;
    const worst = sum?.worstDay;
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Wastage", description: "Inventory waste by item, reason, and day for the selected range.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, extraControls: _jsx(Button, { type: "button", variant: "destructive", size: "sm", onClick: () => navigate("/app/inventory/wastage"), children: "Log wastage" }), children: q.isLoading ?
                    _jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })
                    : q.isError || !sum ?
                        _jsx("p", { className: "text-body text-danger", children: "Could not load report." })
                        : _jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Total waste value", value: formatCurrency(sum.totalWastedValue) }), _jsx(MetricCard, { label: "Items wasted (distinct)", value: formatCompactInt(sum.totalWastedItems) }), _jsx(MetricCard, { label: "Worst day", value: worst ? `${worst.date} · ${formatCurrency(worst.value)}` : "—" }), _jsx(MetricCard, { label: "Most wasted item", value: mostWasted ? `${mostWasted.itemName} · ${formatCurrency(mostWasted.wastedValue)}` : "—" })] }), _jsx(Card, { className: "border-danger/25 p-4 shadow-soft", children: _jsx(ReportChart, { type: "barHorizontal", data: barTop, yKey: "name", xKey: "value", fill: DESTRUCTIVE_FILL, xTickMoney: true }) }), _jsxs("div", { className: "grid grid-cols-1 gap-4 lg:grid-cols-2", children: [_jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "mb-2 text-heading font-semibold text-primary", children: "By item" }), _jsxs(Table, { columnTemplate: ITEM_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Item" }), _jsx(TableCell, { children: "Unit" }), _jsx(TableCell, { className: "text-right", children: "Qty wasted" }), _jsx(TableCell, { className: "text-right", children: "Est. value" }), _jsx(TableCell, { className: "text-right", children: "Events" })] }), (q.data?.byItem ?? []).map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: r.itemName }), _jsx(TableCell, { className: "text-muted", children: r.unit }), _jsx(TableCell, { className: "text-right tabular-nums", children: r.totalWasted }), _jsx(TableCell, { className: "text-right tabular-nums text-danger", children: formatCurrency(r.wastedValue) }), _jsx(TableCell, { className: "text-right", children: r.wastageCount })] }, r.inventoryItemId)))] })] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "mb-2 text-heading font-semibold text-primary", children: "Top reasons" }), _jsx("ol", { className: "space-y-2", children: (q.data?.byReason ?? []).map((r, i) => (_jsxs("li", { className: "flex items-baseline justify-between gap-3 border-b border-border/60 pb-2 text-body last:border-0", children: [_jsxs("span", { className: "flex min-w-0 items-baseline gap-2", children: [_jsxs("span", { className: "w-6 shrink-0 font-semibold text-muted", children: [i + 1, "."] }), _jsx("span", { className: "min-w-0 truncate text-primary", children: r.reason })] }), _jsxs("span", { className: "shrink-0 tabular-nums text-muted", children: [r.count, " events"] })] }, `${r.reason}-${i}`))) })] })] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "mb-2 text-heading font-semibold text-primary", children: "Daily waste value" }), _jsx(ReportChart, { type: "line", data: lineByDay.data, xKey: "date", yTickMoney: true, lines: [{ dataKey: "value", name: "Waste value", stroke: DESTRUCTIVE_FILL }], highlightDot: lineByDay.highlightDot })] })] }) })] }));
}
