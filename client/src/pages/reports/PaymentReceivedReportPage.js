import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { ReceiptDetailBody } from "../../components/receipts/ReceiptDetailBody";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { pctChange } from "../../lib/reportTrend";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(140px,1fr) minmax(100px,1fr) 100px minmax(88px,1fr) minmax(100px,1fr) minmax(100px,1fr) 72px";
function modeLabel(m) {
    return m.replace(/_/g, " ");
}
export function PaymentReceivedReportPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const { range, setRange, apiParams, previousPeriodParams } = useReportDateRange();
    const [page, setPage] = useState(1);
    const pageSize = 50;
    const [exporting, setExporting] = useState(false);
    const [detailOrderId, setDetailOrderId] = useState(null);
    const list = useQuery({
        queryKey: outletId
            ? [...queryKeys.reports.paymentReceived(outletId, apiParams.dateFrom, apiParams.dateTo), page, pageSize]
            : ["reports", "pay", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/payment-received", {
                params: { ...apiParams, page, pageSize },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const prev = useQuery({
        queryKey: outletId
            ? queryKeys.reports.paymentReceived(outletId, previousPeriodParams.dateFrom, previousPeriodParams.dateTo)
            : ["reports", "pay", "prev", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/payment-received", {
                params: { ...previousPeriodParams, page: 1, pageSize: 500 },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const summary = list.data?.summary;
    const prevSummary = prev.data?.summary;
    const trends = useMemo(() => {
        if (!summary || !prevSummary) {
            return { net: null, tips: null, refunds: null, collected: null };
        }
        const gross = Object.values(summary.byMode).reduce((a, b) => a + b, 0) + summary.totalTips;
        const prevGross = Object.values(prevSummary.byMode).reduce((a, b) => a + b, 0) + (prevSummary.totalTips ?? 0);
        return {
            net: pctChange(summary.netAmount, prevSummary.netAmount),
            tips: pctChange(summary.totalTips, prevSummary.totalTips),
            refunds: pctChange(summary.totalRefunds, prevSummary.totalRefunds),
            collected: pctChange(gross, prevGross),
        };
    }, [summary, prevSummary]);
    const topMode = useMemo(() => {
        if (!summary)
            return null;
        const ent = Object.entries(summary.byMode).sort((a, b) => b[1] - a[1])[0];
        return ent && ent[1] > 0 ? ent[0] : null;
    }, [summary]);
    const barData = useMemo(() => {
        if (!summary)
            return [];
        return Object.entries(summary.byMode)
            .filter(([, v]) => v > 0)
            .map(([name, value]) => ({ name: modeLabel(name), value }));
    }, [summary]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/payment-received", `payment-received-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    const items = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Payment received", description: "Individual payment lines for the period, with mode breakdown.", dateRange: range, onDateRangeChange: (v) => {
                    setRange(v);
                    setPage(1);
                }, onExport: onExport, isExporting: exporting, children: list.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : list.isError || !summary ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5", children: [_jsx(MetricCard, { label: "Total collected (modes)", value: formatCurrency(Object.values(summary.byMode).reduce((a, b) => a + b, 0) + summary.totalTips), trend: trends.collected != null ? { pct: trends.collected } : null }), _jsx(MetricCard, { label: "Total tips", value: formatCurrency(summary.totalTips), trend: trends.tips != null ? { pct: trends.tips } : null }), _jsx(MetricCard, { label: "Total refunds", value: formatCurrency(summary.totalRefunds), trend: trends.refunds != null ? { pct: trends.refunds } : null }), _jsx(MetricCard, { label: "Net amount", value: formatCurrency(summary.netAmount), trend: trends.net != null ? { pct: trends.net } : null }), _jsx(MetricCard, { label: "Top mode", value: topMode ? `${modeLabel(topMode)} (${formatCurrency(summary.byMode[topMode] ?? 0)})` : "—" })] }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsx(ReportChart, { type: "barHorizontal", data: barData, yKey: "name", xKey: "value", fill: reportChartPalette.accent, xTickMoney: true }) }), _jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Date / time" }), _jsx(TableCell, { children: "Invoice" }), _jsx(TableCell, { children: "Mode" }), _jsx(TableCell, { className: "text-right", children: "Amount" }), _jsx(TableCell, { children: "Reference" }), _jsx(TableCell, { children: "Recorded by" }), _jsx(TableCell, { children: "Refunded" })] }), items.map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "text-muted", children: format(parseISO(r.recordedAt), "dd MMM yyyy, HH:mm") }), _jsx(TableCell, { children: r.invoiceNumber ? (_jsx("button", { type: "button", className: "font-medium text-accent hover:underline", onClick: () => setDetailOrderId(r.orderId), children: r.invoiceNumber })) : ("—") }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", className: "capitalize", children: modeLabel(r.paymentMode) }) }), _jsx(TableCell, { className: "text-right font-medium tabular-nums", children: formatCurrency(r.amount) }), _jsx(TableCell, { className: "truncate text-muted", title: r.gatewayReference ?? "", children: r.gatewayReference ?? "—" }), _jsx(TableCell, { className: "text-muted", children: r.recordedBy ?? "—" }), _jsx(TableCell, { children: r.isRefunded ? _jsx(Badge, { variant: "danger", children: "Refunded" }) : null })] }, r.paymentId)))] }), total > 0 ? (_jsxs("div", { className: "flex items-center justify-center gap-4", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)), children: _jsx(ChevronLeft, { className: "h-5 w-5" }) }), _jsxs("span", { className: "text-body text-muted", children: ["Page ", page, " of ", totalPages] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page >= totalPages, onClick: () => setPage((p) => p + 1), children: _jsx(ChevronRight, { className: "h-5 w-5" }) })] })) : null, _jsx(SlideOver, { isOpen: Boolean(detailOrderId), onClose: () => setDetailOrderId(null), title: "Receipt detail", className: "max-w-lg", children: detailOrderId ? (_jsx(ReceiptDetailBody, { orderId: detailOrderId, outletId: outletId, onRefunded: () => {
                                    void list.refetch();
                                    void queryClient.invalidateQueries({ queryKey: ["reports"] });
                                } })) : null })] })) })] }));
}
