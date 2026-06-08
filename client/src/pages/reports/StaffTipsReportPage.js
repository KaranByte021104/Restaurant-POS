import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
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
const TIPS_COLS = "minmax(140px,1.2fr) minmax(88px,0.8fr) minmax(88px,1fr) 88px minmax(88px,1fr)";
export function StaffTipsReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [staffId, setStaffId] = useState("");
    const [exporting, setExporting] = useState(false);
    const staffList = useQuery({
        queryKey: queryKeys.settings.staff.list,
        queryFn: async () => {
            const res = await api.get("/settings/staff");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const q = useQuery({
        queryKey: outletId
            ? queryKeys.reports.staffTips(outletId, apiParams.dateFrom, apiParams.dateTo, staffId)
            : ["r", "tips", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/staff-tips", {
                params: { ...apiParams, ...(staffId ? { staffId } : {}) },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const barData = useMemo(() => {
        const rows = [...(q.data?.byStaff ?? [])].sort((a, b) => b.totalTips - a.totalTips);
        const pooled = q.data?.pooledTotal ?? 0;
        const out = rows.map((r) => ({ name: r.staffName, tips: r.totalTips }));
        if (pooled > 0)
            out.push({ name: "Pooled", tips: pooled });
        return out;
    }, [q.data]);
    const lineByDay = useMemo(() => (q.data?.byDay ?? []).map((d) => ({
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
        pooled: d.pooled,
        attributed: d.attributed,
    })), [q.data?.byDay]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/staff-tips", `staff-tips-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, {
                ...apiParams,
                ...(staffId ? { staffId } : {}),
            });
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
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Staff tips", description: "Tips attributed to staff vs pooled, for the selected range.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, extraControls: _jsxs("div", { children: [_jsx("span", { className: "text-label text-muted", children: "Staff" }), _jsxs("select", { className: "mt-1 block w-52 rounded-lg border border-border bg-card px-2 py-1.5 text-body", value: staffId, onChange: (e) => setStaffId(e.target.value), children: [_jsx("option", { value: "", children: "All staff" }), (staffList.data ?? []).map((s) => (_jsx("option", { value: s.id, children: s.fullName }, s.id)))] })] }), children: q.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : q.isError || !sum ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Grand total tips", value: formatCurrency(sum.grandTotalTips) }), _jsx(MetricCard, { label: "Pooled tips", value: formatCurrency(sum.pooledTips) }), _jsx(MetricCard, { label: "Attributed tips", value: formatCurrency(sum.attributedTips) }), _jsx(MetricCard, { label: "Staff receiving tips", value: formatCompactInt(q.data?.byStaff?.length ?? 0) })] }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsx(ReportChart, { type: "barHorizontal", data: barData, yKey: "name", xKey: "tips", fill: reportChartPalette.accent, xTickMoney: true }) }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsxs(Table, { columnTemplate: TIPS_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Staff name" }), _jsx(TableCell, { children: "Role" }), _jsx(TableCell, { className: "text-right", children: "Total tips" }), _jsx(TableCell, { className: "text-right", children: "Tip count" }), _jsx(TableCell, { className: "text-right", children: "Avg / order" })] }), (q.data?.byStaff ?? []).map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: r.staffName }), _jsx(TableCell, { className: "capitalize text-muted", children: r.role.replace(/_/g, " ") }), _jsx(TableCell, { className: "text-right font-medium tabular-nums", children: formatCurrency(r.totalTips) }), _jsx(TableCell, { className: "text-right", children: r.tipCount }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.averageTipPerOrder) })] }, r.staffId))), _jsxs(TableRow, { className: "bg-surface/50 text-muted", children: [_jsx(TableCell, { children: "Pooled (unattributed)" }), _jsx(TableCell, { children: "\u2014" }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(q.data?.pooledTotal ?? 0) }), _jsx(TableCell, { className: "text-right", children: "\u2014" }), _jsx(TableCell, { className: "text-right", children: "\u2014" })] })] }) }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "mb-2 text-heading font-semibold text-primary", children: "Daily tips" }), _jsx(ReportChart, { type: "line", data: lineByDay, xKey: "date", yTickMoney: true, lines: [
                                        { dataKey: "attributed", name: "Attributed", stroke: reportChartPalette.success },
                                        { dataKey: "pooled", name: "Pooled", stroke: reportChartPalette.muted },
                                    ] })] })] })) })] }));
}
