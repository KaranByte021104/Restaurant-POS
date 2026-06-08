import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useMemo, useState } from "react";
import { Card } from "../../components/ui/Card";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { pctChange } from "../../lib/reportTrend";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { Spinner } from "../../components/ui/Spinner";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "100px 72px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(72px,0.8fr) minmax(72px,0.8fr) minmax(72px,0.8fr)";
export function DailySalesReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams, previousPeriodParams } = useReportDateRange();
    const [exporting, setExporting] = useState(false);
    const main = useQuery({
        queryKey: outletId
            ? queryKeys.reports.dailySales(outletId, apiParams.dateFrom, apiParams.dateTo)
            : ["reports", "daily", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/daily-sales", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const prev = useQuery({
        queryKey: outletId
            ? queryKeys.reports.dailySales(outletId, previousPeriodParams.dateFrom, previousPeriodParams.dateTo)
            : ["reports", "daily", "prev", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/daily-sales", { params: previousPeriodParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const trends = useMemo(() => {
        const c = main.data?.summary;
        const p = prev.data?.summary;
        if (!c || !p) {
            return { sales: null, orders: null, aov: null, disc: null, tax: null };
        }
        return {
            sales: pctChange(c.totalSales, p.totalSales),
            orders: pctChange(c.totalOrders, p.totalOrders),
            aov: pctChange(c.averageOrderValue, p.averageOrderValue),
            disc: pctChange(c.totalDiscount, p.totalDiscount),
            tax: pctChange(c.totalTax, p.totalTax),
        };
    }, [main.data, prev.data]);
    const lineData = useMemo(() => (main.data?.daily ?? []).map((d) => ({
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
        totalSales: d.totalSales,
        dine_in: d.byServiceMode.dine_in,
        takeaway: d.byServiceMode.takeaway,
    })), [main.data]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/daily-sales", `daily-sales-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    const s = main.data?.summary;
    const peak = s?.peakDay ?? null;
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Daily sales", description: "Sales and orders by day for the selected range. Peak day is highlighted.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: main.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : main.isError || !s ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5", children: [_jsx(MetricCard, { label: "Total sales", value: formatCurrency(s.totalSales), trend: trends.sales != null ? { pct: trends.sales } : null }), _jsx(MetricCard, { label: "Total orders", value: formatCompactInt(s.totalOrders), trend: trends.orders != null ? { pct: trends.orders } : null }), _jsx(MetricCard, { label: "Avg order value", value: formatCurrency(s.averageOrderValue), trend: trends.aov != null ? { pct: trends.aov } : null }), _jsx(MetricCard, { label: "Total discount", value: formatCurrency(s.totalDiscount), trend: trends.disc != null ? { pct: trends.disc } : null }), _jsx(MetricCard, { label: "Total tax", value: formatCurrency(s.totalTax), trend: trends.tax != null ? { pct: trends.tax } : null })] }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsx(ReportChart, { type: "line", data: lineData, xKey: "date", yTickMoney: true, lines: [
                                    { dataKey: "totalSales", name: "Total sales", stroke: reportChartPalette.accent },
                                    { dataKey: "dine_in", name: "Dine-in", stroke: reportChartPalette.success },
                                    { dataKey: "takeaway", name: "Takeaway", stroke: reportChartPalette.warning },
                                ] }) }), _jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Date" }), _jsx(TableCell, { children: "Orders" }), _jsx(TableCell, { className: "text-right", children: "Sales" }), _jsx(TableCell, { className: "text-right", children: "Discount" }), _jsx(TableCell, { className: "text-right", children: "Tax" }), _jsx(TableCell, { className: "text-right", children: "Add. chg." }), _jsx(TableCell, { className: "text-right", children: "AOV" }), _jsx(TableCell, { className: "text-right", children: "Dine-in" }), _jsx(TableCell, { className: "text-right", children: "Takeaway" }), _jsx(TableCell, { className: "text-right", children: "Delivery" })] }), (main.data?.daily ?? []).map((d) => (_jsxs(TableRow, { className: cn(d.totalOrders === 0 && "text-muted", peak && d.date === peak && "border-l-2 border-accent"), children: [_jsx(TableCell, { children: format(parseISO(`${d.date}T12:00:00`), "dd MMM yyyy") }), _jsx(TableCell, { children: d.totalOrders }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.totalSales) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.totalDiscount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.totalTax) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.totalAdditionalCharges) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.averageOrderValue) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.byServiceMode.dine_in) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.byServiceMode.takeaway) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(d.byServiceMode.delivery) })] }, d.date))), _jsxs(TableRow, { className: "font-medium text-primary", children: [_jsx(TableCell, { children: "Total" }), _jsx(TableCell, { children: s.totalOrders }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalSales) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalDiscount) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalTax) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.totalAdditionalCharges) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(s.averageOrderValue) }), _jsx(TableCell, { colSpan: 3 })] })] })] })) })] }));
}
