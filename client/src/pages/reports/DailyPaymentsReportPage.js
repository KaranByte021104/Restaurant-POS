import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const MODES = ["cash", "card", "upi", "wallet", "bnpl", "voucher", "custom"];
function modeAmount(row, m) {
    return row[m];
}
function rowPeriodLabel(row, granularity) {
    if (granularity === "daily")
        return row.date;
    return row.period;
}
const STACK_COLORS = [
    reportChartPalette.accent,
    reportChartPalette.success,
    reportChartPalette.warning,
    reportChartPalette.danger,
    reportChartPalette.muted,
    "hsl(200 60% 45%)",
    "hsl(280 35% 50%)",
];
function modeLabel(k) {
    return k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
export function DailyPaymentsReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [granularity, setGranularity] = useState("daily");
    const [exporting, setExporting] = useState(false);
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.dailyPayments(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "dp", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/daily-payments", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const rows = useMemo(() => {
        const d = q.data;
        if (!d)
            return [];
        if (granularity === "weekly")
            return d.weeklyBreakdown;
        if (granularity === "monthly")
            return d.monthlyBreakdown;
        return d.daily;
    }, [q.data, granularity]);
    const periodKey = granularity === "daily" ? "date" : "period";
    const chartData = useMemo(() => {
        return rows.map((r) => {
            const rk = rowPeriodLabel(r, granularity);
            const o = { [periodKey]: rk };
            for (const m of MODES) {
                o[m] = modeAmount(r, m);
            }
            return o;
        });
    }, [rows, periodKey, granularity]);
    const stackKeys = useMemo(() => {
        const totals = {};
        for (const m of MODES)
            totals[m] = 0;
        for (const r of rows) {
            for (const m of MODES)
                totals[m] = (totals[m] ?? 0) + modeAmount(r, m);
        }
        return MODES.filter((m) => (totals[m] ?? 0) > 0).map((m, i) => ({
            key: m,
            name: modeLabel(m),
            fill: STACK_COLORS[i % STACK_COLORS.length] ?? reportChartPalette.accent,
        }));
    }, [rows]);
    const summaryCards = useMemo(() => {
        const t = {};
        for (const m of MODES)
            t[m] = 0;
        for (const r of q.data?.daily ?? []) {
            for (const m of MODES)
                t[m] = (t[m] ?? 0) + modeAmount(r, m);
        }
        return MODES.filter((m) => (t[m] ?? 0) > 0).map((m) => ({ key: m, label: modeLabel(m), value: t[m] ?? 0 }));
    }, [q.data]);
    const colTemplate = useMemo(() => {
        const n = 1 + stackKeys.length + 1;
        return Array.from({ length: n }, () => "minmax(72px,1fr)").join(" ");
    }, [stackKeys.length]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/daily-payments", `daily-payments-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Daily payments", description: "Stacked payment modes by day, week, or month.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: q.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : q.isError ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: "flex flex-wrap gap-2", children: ["daily", "weekly", "monthly"].map((g) => (_jsx(Button, { type: "button", size: "sm", variant: granularity === g ? "primary" : "secondary", onClick: () => setGranularity(g), children: g === "daily" ? "Daily" : g === "weekly" ? "Weekly" : "Monthly" }, g))) }), _jsx("div", { className: "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4", children: summaryCards.map((c) => (_jsx(MetricCard, { label: c.label, value: formatCurrency(c.value) }, c.key))) }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsx(ReportChart, { type: "stackedBar", data: chartData, xKey: periodKey, stackKeys: stackKeys, yTickMoney: true }) }), _jsxs(Table, { columnTemplate: colTemplate, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: granularity === "daily" ? "Date" : "Period" }), stackKeys.map((s) => (_jsx(TableCell, { className: "text-right", children: s.name }, s.key))), _jsx(TableCell, { className: "text-right", children: "Total" })] }), rows.map((r) => {
                                    const key = rowPeriodLabel(r, granularity);
                                    const total = MODES.reduce((s, m) => s + modeAmount(r, m), 0);
                                    return (_jsxs(TableRow, { children: [_jsx(TableCell, { children: key }), stackKeys.map((s) => (_jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(modeAmount(r, s.key)) }, s.key))), _jsx(TableCell, { className: "text-right font-medium tabular-nums", children: formatCurrency(total) })] }, key));
                                })] })] })) })] }));
}
