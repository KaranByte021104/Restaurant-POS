import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(120px,1.2fr) minmax(88px,0.9fr) 100px minmax(72px,0.8fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(100px,1fr)";
function commissionTypeLabel(row) {
    const t = row.commissionType.toLowerCase();
    if (t.includes("percent") || t === "%" || t === "pct")
        return "percentage";
    return "flat";
}
export function StaffCommissionReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [exporting, setExporting] = useState(false);
    const staffConfigured = useQuery({
        queryKey: queryKeys.settings.staff.list,
        queryFn: async () => {
            const res = await api.get("/settings/staff");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.staffCommission(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "sc", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/staff-commission", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const configuredCount = useMemo(() => (staffConfigured.data ?? []).filter((s) => s.commission_type === "percentage" || s.commission_type === "flat").length, [staffConfigured.data]);
    const dualData = useMemo(() => (q.data?.byStaff ?? []).map((r) => ({
        name: r.staffName,
        sales: r.totalSales,
        commission: r.commissionEarned,
    })), [q.data?.byStaff]);
    const totals = useMemo(() => {
        const rows = q.data?.byStaff ?? [];
        return {
            orders: rows.reduce((s, r) => s + r.totalOrders, 0),
            sales: rows.reduce((s, r) => s + r.totalSales, 0),
            commission: rows.reduce((s, r) => s + r.commissionEarned, 0),
        };
    }, [q.data?.byStaff]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/staff-commission", `staff-commission-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    const highest = sum?.highestEarner;
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Staff commission", description: "Sales and commission earned per team member for the selected range.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: q.isLoading || staffConfigured.isLoading ?
                    _jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })
                    : q.isError || !sum ?
                        _jsx("p", { className: "text-body text-danger", children: "Could not load report." })
                        : _jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Total commission payout", value: formatCurrency(sum.totalCommissionPayout) }), _jsx(MetricCard, { label: "Highest earner", value: highest ? `${highest.name} · ${formatCurrency(highest.amount)}` : "—" }), _jsx(MetricCard, { label: "Staff with commission configured", value: formatCompactInt(configuredCount) }), _jsx(MetricCard, { label: "Staff in report (with sales)", value: formatCompactInt(q.data?.byStaff?.length ?? 0) })] }), _jsx(Card, { className: "p-4 shadow-soft", children: configuredCount === 0 ?
                                        _jsxs("div", { className: "flex min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center", children: [_jsx("p", { className: "max-w-md text-body text-muted", children: "No staff have commission configured. Set up commission in Staff Settings." }), _jsx(Link, { to: "/app/settings/staff", className: "text-body font-medium text-accent underline-offset-2 hover:underline", children: "Go to Staff Settings" })] })
                                        : dualData.length === 0 ?
                                            _jsxs("div", { className: "flex min-h-[200px] flex-col items-center justify-center gap-2 text-body text-muted", children: [_jsx("p", { children: "No commission-eligible sales in this period." }), _jsx(Link, { to: "/app/settings/staff", className: "font-medium text-accent underline-offset-2 hover:underline", children: "Go to Staff Settings" })] })
                                            : _jsx(ReportChart, { type: "dualAxisBar", data: dualData, xKey: "name", left: { dataKey: "sales", name: "Total sales", fill: reportChartPalette.muted }, right: { dataKey: "commission", name: "Commission", fill: reportChartPalette.accent }, leftMoney: true, rightMoney: true }) }), configuredCount > 0 ?
                                    _jsx(Card, { className: "p-4 shadow-soft", children: _jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Staff name" }), _jsx(TableCell, { children: "Role" }), _jsx(TableCell, { children: "Type" }), _jsx(TableCell, { className: "text-right", children: "Rate / amount" }), _jsx(TableCell, { className: "text-right", children: "Orders" }), _jsx(TableCell, { className: "text-right", children: "Sales" }), _jsx(TableCell, { className: "text-right", children: "Commission" })] }), (q.data?.byStaff ?? []).map((r) => {
                                                    const kind = commissionTypeLabel(r);
                                                    return (_jsxs(TableRow, { children: [_jsx(TableCell, { children: r.staffName }), _jsx(TableCell, { className: "capitalize text-muted", children: r.role.replace(/_/g, " ") }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", className: "text-label capitalize", children: kind === "percentage" ? "%" : "Flat" }) }), _jsx(TableCell, { className: "text-right tabular-nums", children: kind === "percentage" ? `${r.commissionValue}%` : formatCurrency(r.commissionValue) }), _jsx(TableCell, { className: "text-right", children: r.totalOrders }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.totalSales) }), _jsx(TableCell, { className: cn("text-right font-medium tabular-nums", r.commissionEarned > 0 ? "text-success" : "text-muted"), children: formatCurrency(r.commissionEarned) })] }, r.staffId));
                                                }), _jsxs(TableRow, { className: "bg-surface/60 font-medium", children: [_jsx(TableCell, { colSpan: 4, children: "Totals" }), _jsx(TableCell, { className: "text-right", children: totals.orders }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(totals.sales) }), _jsx(TableCell, { className: "text-right tabular-nums text-success", children: formatCurrency(totals.commission) })] })] }) })
                                    : null] }) })] }));
}
