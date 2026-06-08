import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { groupSmallSlices } from "../../lib/chartUtils";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { usePaginatedData } from "../../hooks/usePaginatedData";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const CAT_COLS = "minmax(120px,1.2fr) 100px minmax(88px,1fr) 88px";
const TX_COLS = "minmax(120px,1fr) minmax(100px,0.9fr) minmax(140px,1.2fr) minmax(88px,0.8fr) minmax(100px,1fr) minmax(88px,0.8fr)";
const PIE_COLORS = [
    reportChartPalette.accent,
    reportChartPalette.success,
    reportChartPalette.warning,
    reportChartPalette.danger,
    reportChartPalette.muted,
    "hsl(200 60% 45%)",
    "hsl(280 35% 50%)",
];
export function ExpensesReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [exporting, setExporting] = useState(false);
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.expenses(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "exp", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/expenses", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const items = q.data?.transactions.items ?? [];
    const { page, setPage, totalPages, slice, resetPage } = usePaginatedData(items, 20);
    useEffect(() => {
        resetPage();
    }, [apiParams.dateFrom, apiParams.dateTo, resetPage]);
    const pieData = useMemo(() => {
        const raw = (q.data?.byCategory ?? []).map((c) => ({ name: c.category, value: c.totalAmount }));
        return groupSmallSlices(raw, 7);
    }, [q.data?.byCategory]);
    const lineByDay = useMemo(() => (q.data?.byDay ?? []).map((d) => ({
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
        total: d.totalExpenses,
    })), [q.data?.byDay]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/expenses", `expenses-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    const s = q.data?.summary;
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Expenses", description: "Petty cash spending by category and day for the selected range.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: q.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : q.isError || !s ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Total expenses", value: formatCurrency(s.totalExpenses) }), _jsx(MetricCard, { label: "Average per day", value: formatCurrency(s.averagePerDay) }), _jsx(MetricCard, { label: "Highest spending day", value: s.highestDay ? format(parseISO(`${s.highestDay.date}T12:00:00`), "d MMM yyyy") : "—" }), _jsx(MetricCard, { label: "Most used category", value: s.mostUsedCategory ?? "—" })] }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsx(ReportChart, { type: "pie", data: pieData, colors: PIE_COLORS, legendPosition: "right" }) }), _jsxs("div", { className: "grid grid-cols-1 gap-4 lg:grid-cols-2", children: [_jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "text-heading font-semibold text-primary", children: "By category" }), _jsxs(Table, { className: "mt-3", columnTemplate: CAT_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Category" }), _jsx(TableCell, { className: "text-right", children: "Count" }), _jsx(TableCell, { className: "text-right", children: "Total" }), _jsx(TableCell, { className: "text-right", children: "%" })] }), (q.data?.byCategory ?? []).map((c) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: c.category }), _jsx(TableCell, { className: "text-right", children: c.transactionCount }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(c.totalAmount) }), _jsxs(TableCell, { className: "text-right tabular-nums", children: [c.percentageOfTotal.toFixed(1), "%"] })] }, c.category)))] })] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "text-heading font-semibold text-primary", children: "Daily total" }), _jsx(ReportChart, { type: "line", data: lineByDay, xKey: "date", yTickMoney: true, lines: [{ dataKey: "total", name: "Expenses", stroke: reportChartPalette.accent }] })] })] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "text-heading font-semibold text-primary", children: "Transactions" }), _jsxs(Table, { className: "mt-3", columnTemplate: TX_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Date / time" }), _jsx(TableCell, { children: "Category" }), _jsx(TableCell, { children: "Description" }), _jsx(TableCell, { className: "text-right", children: "Amount" }), _jsx(TableCell, { children: "Recorded by" }), _jsx(TableCell, { children: "Reference" })] }), slice.map((t) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "text-muted", children: format(parseISO(t.recordedAt), "dd MMM yyyy, HH:mm") }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: t.category }) }), _jsx(TableCell, { children: t.description }), _jsx(TableCell, { className: "text-right font-medium tabular-nums", children: formatCurrency(t.amount) }), _jsx(TableCell, { children: t.paidByName }), _jsx(TableCell, { className: "text-muted", children: t.receiptReference ?? "—" })] }, t.id)))] }), items.length > 0 ? (_jsxs("div", { className: "mt-4 flex items-center justify-center gap-4", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)), children: _jsx(ChevronLeft, { className: "h-5 w-5" }) }), _jsxs("span", { className: "text-body text-muted", children: ["Page ", page, " of ", totalPages] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page >= totalPages, onClick: () => setPage((p) => p + 1), children: _jsx(ChevronRight, { className: "h-5 w-5" }) })] })) : null] })] })) })] }));
}
