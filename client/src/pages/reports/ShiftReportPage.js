import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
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
import { cn } from "../../lib/cn";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { downloadShiftReportPdf, shiftReportPdfErrorMessage } from "../../lib/shiftReportPdf";
const COLS = "minmax(88px,1fr) minmax(88px,1fr) minmax(120px,1fr) minmax(120px,1fr) 72px minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr)";
export function ShiftReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [page, setPage] = useState(1);
    const pageSize = 20;
    const [registerId, setRegisterId] = useState("");
    const [staffId, setStaffId] = useState("");
    const [expanded, setExpanded] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [pdfShiftId, setPdfShiftId] = useState(null);
    const fk = useMemo(() => JSON.stringify({ registerId, staffId }), [registerId, staffId]);
    const list = useQuery({
        queryKey: outletId ? queryKeys.reports.shift(outletId, apiParams.dateFrom, apiParams.dateTo, fk) : ["r", "sh", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/shift", {
                params: {
                    ...apiParams,
                    page,
                    pageSize,
                    registerId: registerId || undefined,
                    staffId: staffId || undefined,
                },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const chartQ = useQuery({
        queryKey: outletId
            ? [...queryKeys.reports.shift(outletId, apiParams.dateFrom, apiParams.dateTo, fk), "chart20"]
            : ["r", "sh", "chart", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/shift", {
                params: {
                    ...apiParams,
                    page: 1,
                    pageSize: 20,
                    registerId: registerId || undefined,
                    staffId: staffId || undefined,
                },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const registers = useQuery({
        queryKey: queryKeys.settings.registers.list,
        queryFn: async () => {
            const res = await api.get("/settings/registers");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const staff = useQuery({
        queryKey: queryKeys.settings.staff.list,
        queryFn: async () => {
            const res = await api.get("/settings/staff");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const items = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const chartRows = useMemo(() => {
        const slice = [...(chartQ.data?.items ?? [])].sort((a, b) => parseISO(b.startedAt).getTime() - parseISO(a.startedAt).getTime());
        return slice.slice(0, 20).map((s) => ({
            label: format(parseISO(s.startedAt), "dd MMM HH:mm"),
            sales: s.totalSales,
        }));
    }, [chartQ.data]);
    const truncated = (chartQ.data?.total ?? 0) > 20;
    const metrics = useMemo(() => {
        let sales = 0;
        let varSum = 0;
        for (const s of items) {
            sales += s.totalSales;
            if (s.cashVariance != null)
                varSum += Math.abs(s.cashVariance);
        }
        return {
            sales,
            avg: items.length ? sales / items.length : 0,
            varSum,
        };
    }, [items]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/shift", `shifts-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, {
                ...apiParams,
                registerId: registerId || undefined,
                staffId: staffId || undefined,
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
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Shift report", description: "Closed and open shifts overlapping the selected range.", dateRange: range, onDateRangeChange: (v) => {
                    setRange(v);
                    setPage(1);
                }, onExport: onExport, isExporting: exporting, extraControls: _jsxs("div", { className: "flex flex-wrap gap-3", children: [_jsxs("div", { children: [_jsx("span", { className: "text-label text-muted", children: "Register" }), _jsxs("select", { className: "mt-1 block w-44 rounded-lg border border-border bg-card px-2 py-1.5 text-body", value: registerId, onChange: (e) => {
                                        setRegisterId(e.target.value);
                                        setPage(1);
                                    }, children: [_jsx("option", { value: "", children: "All" }), (registers.data ?? []).map((r) => (_jsx("option", { value: r.id, children: r.name }, r.id)))] })] }), _jsxs("div", { children: [_jsx("span", { className: "text-label text-muted", children: "Staff" }), _jsxs("select", { className: "mt-1 block w-44 rounded-lg border border-border bg-card px-2 py-1.5 text-body", value: staffId, onChange: (e) => {
                                        setStaffId(e.target.value);
                                        setPage(1);
                                    }, children: [_jsx("option", { value: "", children: "All" }), (staff.data ?? []).map((s) => (_jsx("option", { value: s.id, children: s.fullName }, s.id)))] })] })] }), children: list.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : list.isError ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Shifts (in range)", value: String(total) }), _jsx(MetricCard, { label: "Sales (page)", value: formatCurrency(metrics.sales) }), _jsx(MetricCard, { label: "Avg sales / shift (page)", value: formatCurrency(metrics.avg) }), _jsx(MetricCard, { label: "\u03A3 |cash variance| (page)", value: formatCurrency(metrics.varSum) })] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx(ReportChart, { type: "bar", data: chartRows, xKey: "label", yTickMoney: true, bars: [{ dataKey: "sales", name: "Sales", fill: reportChartPalette.accent }] }), truncated ? _jsx("p", { className: "mt-2 text-label text-muted", children: "Showing 20 most recent shifts on the chart." }) : null] }), _jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Register" }), _jsx(TableCell, { children: "Staff" }), _jsx(TableCell, { children: "Start" }), _jsx(TableCell, { children: "End" }), _jsx(TableCell, { children: "Duration" }), _jsx(TableCell, { className: "text-right", children: "Open" }), _jsx(TableCell, { className: "text-right", children: "Close" }), _jsx(TableCell, { className: "text-right", children: "Var" }), _jsx(TableCell, { className: "text-right", children: "Sales" }), _jsx(TableCell, { className: "text-right", children: "Orders" }), _jsx(TableCell, { className: "text-right", children: "Cash" }), _jsx(TableCell, { className: "text-right", children: "Card" }), _jsx(TableCell, { className: "text-right", children: "UPI" }), _jsx(TableCell, { className: "text-right", children: "Tips" })] }), items.map((s) => (_jsxs(Fragment, { children: [_jsxs(TableRow, { className: "cursor-pointer", onClick: () => setExpanded((x) => (x === s.shiftId ? null : s.shiftId)), children: [_jsx(TableCell, { children: s.registerName }), _jsx(TableCell, { children: s.staffName }), _jsx(TableCell, { className: "text-muted", children: format(parseISO(s.startedAt), "dd MMM HH:mm") }), _jsx(TableCell, { className: "text-muted", children: s.endedAt ? format(parseISO(s.endedAt), "dd MMM HH:mm") : "—" }), _jsxs(TableCell, { children: [s.duration, " min"] }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.openingFloat) }), _jsx(TableCell, { className: "text-right tabular-nums", children: s.closingFloat != null ? formatCurrency(s.closingFloat) : "—" }), _jsx(TableCell, { className: cn("text-right tabular-nums", s.cashVariance == null ? "" : s.cashVariance < 0 ? "text-danger" : "text-success"), children: s.cashVariance != null ? formatCurrency(s.cashVariance) : "—" }), _jsx(TableCell, { className: "text-right font-medium tabular-nums", children: formatCurrency(s.totalSales) }), _jsx(TableCell, { className: "text-right", children: s.totalOrders }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalCash) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalCard) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalUPI) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalTips) })] }), expanded === s.shiftId ? (_jsx(TableRow, { children: _jsxs(TableCell, { colSpan: 14, className: "bg-surface/50 p-4", children: [_jsxs("p", { className: "text-body text-muted", children: ["Other modes: ", formatCurrency(s.totalOtherModes), " \u00B7 Discount ", formatCurrency(s.totalDiscount), " \u00B7 Tax", " ", formatCurrency(s.totalTax)] }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", className: "mt-2", disabled: !s.endedAt, loading: pdfShiftId === s.shiftId, onClick: () => {
                                                            if (!s.endedAt)
                                                                return;
                                                            setPdfShiftId(s.shiftId);
                                                            void downloadShiftReportPdf(s.shiftId)
                                                                .catch((e) => emitToast(shiftReportPdfErrorMessage(e)))
                                                                .finally(() => setPdfShiftId(null));
                                                        }, children: "Download shift report PDF" })] }) })) : null] }, s.shiftId)))] }), total > 0 ? (_jsxs("div", { className: "flex items-center justify-center gap-4", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)), children: _jsx(ChevronLeft, { className: "h-5 w-5" }) }), _jsxs("span", { className: "text-body text-muted", children: ["Page ", page, " of ", totalPages] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page >= totalPages, onClick: () => setPage((p) => p + 1), children: _jsx(ChevronRight, { className: "h-5 w-5" }) })] })) : null] })) })] }));
}
