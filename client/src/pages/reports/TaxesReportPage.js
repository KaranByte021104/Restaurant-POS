import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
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
const RATE_COLS = "minmax(100px,1fr) minmax(88px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(88px,1fr)";
const DAY_COLS = "100px minmax(100px,1fr) minmax(88px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(88px,1fr)";
export function TaxesReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [exporting, setExporting] = useState(false);
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.taxes(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "tax", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/taxes", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const taxableTotal = useMemo(() => (q.data?.byRate ?? []).reduce((s, r) => s + r.taxableAmount, 0), [q.data]);
    const barData = useMemo(() => (q.data?.byRate ?? []).map((r) => ({
        rate: r.slabLabel,
        CGST: r.cgstAmount,
        SGST: r.sgstAmount,
        IGST: r.igstAmount,
    })), [q.data]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/taxes", `taxes-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Taxes (GST)", description: "GST collected by slab for the selected period.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: q.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : q.isError || !s ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5", children: [_jsx(MetricCard, { label: "Total taxable", value: formatCurrency(taxableTotal) }), _jsx(MetricCard, { label: "Total CGST", value: formatCurrency(s.totalCgst) }), _jsx(MetricCard, { label: "Total SGST", value: formatCurrency(s.totalSgst) }), _jsx(MetricCard, { label: "Total IGST", value: formatCurrency(s.totalIgst) }), _jsx(MetricCard, { label: "Total tax", value: formatCurrency(s.totalTax) })] }), _jsx("p", { className: "text-label text-muted", children: "This report reflects GST collected on completed orders within the selected period. Verify with your CA before filing." }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsx(ReportChart, { type: "bar", data: barData, xKey: "rate", yTickMoney: true, bars: [
                                    { dataKey: "CGST", name: "CGST", fill: reportChartPalette.accent },
                                    { dataKey: "SGST", name: "SGST", fill: reportChartPalette.success },
                                    { dataKey: "IGST", name: "IGST", fill: reportChartPalette.warning },
                                ] }) }), _jsx("h2", { className: "text-heading font-semibold text-primary", children: "By rate" }), _jsxs(Table, { columnTemplate: RATE_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Rate" }), _jsx(TableCell, { className: "text-right", children: "Taxable" }), _jsx(TableCell, { className: "text-right", children: "CGST" }), _jsx(TableCell, { className: "text-right", children: "SGST" }), _jsx(TableCell, { className: "text-right", children: "IGST" }), _jsx(TableCell, { className: "text-right", children: "Total tax" })] }), (q.data?.byRate ?? []).map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: r.slabLabel }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.taxableAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.cgstAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.sgstAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.igstAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.totalTax) })] }, r.slabLabel)))] }), _jsx("h2", { className: "text-heading font-semibold text-primary", children: "By day" }), _jsxs(Table, { columnTemplate: DAY_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Date" }), _jsx(TableCell, { children: "Rate" }), _jsx(TableCell, { className: "text-right", children: "Taxable" }), _jsx(TableCell, { className: "text-right", children: "CGST" }), _jsx(TableCell, { className: "text-right", children: "SGST" }), _jsx(TableCell, { className: "text-right", children: "IGST" }), _jsx(TableCell, { className: "text-right", children: "Total tax" })] }), (q.data?.byDay ?? []).flatMap((day) => day.byRate.map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: day.date }), _jsx(TableCell, { children: r.slabLabel }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.taxableAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.cgstAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.sgstAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.igstAmount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.totalTax) })] }, `${day.date}-${r.slabLabel}`))))] })] })) })] }));
}
