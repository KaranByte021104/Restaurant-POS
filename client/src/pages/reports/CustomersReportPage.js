import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { usePreferences } from "../../hooks/usePreferences";
import { format, parseISO } from "date-fns";
import { useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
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
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { loyaltyTierClass } from "../../constants/loyalty";
const COLS = "minmax(120px,1.2fr) minmax(100px,1fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(100px,1fr) 88px 72px";
const COLS_NO_LOYALTY = "minmax(120px,1.2fr) minmax(100px,1fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) 72px";
export function CustomersReportPage() {
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [exporting, setExporting] = useState(false);
    const q = useQuery({
        queryKey: outletId ? queryKeys.reports.customers(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "cust", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/customers", { params: apiParams });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const { loyaltyEnabled } = usePreferences();
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/customers", `customers-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
    const retention = q.data?.retention;
    const retentionNote = retention?.retentionRate != null ?
        `${retention.retentionRate.toFixed(1)}% of customers who ordered in the previous period also ordered again in this range (${retention.customersFromPreviousPeriod} eligible).`
        : "Retention compares this range to the previous period; not enough overlap to compute a rate yet.";
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Customers", description: "Spend and activity by customer for the selected range.", dateRange: range, onDateRangeChange: setRange, onExport: onExport, isExporting: exporting, children: q.isLoading ?
                    _jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })
                    : q.isError || !sum ?
                        _jsx("p", { className: "text-body text-danger", children: "Could not load report." })
                        : _jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Total customers", value: formatCompactInt(sum.totalCustomers) }), _jsx(MetricCard, { label: "New in period", value: formatCompactInt(sum.newCustomers) }), _jsx(MetricCard, { label: "Returning in period", value: formatCompactInt(sum.returningCustomers) }), _jsx(MetricCard, { label: "Top spender", value: sum.topSpender ? `${sum.topSpender.name} · ${formatCurrency(sum.topSpender.totalSpend)}` : "—" }), loyaltyEnabled ? (_jsx(MetricCard, { label: "Total Points Outstanding", value: formatCompactInt(sum.totalLoyaltyPointsOutstanding ?? 0) })) : null] }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsxs("p", { className: "text-body text-muted", children: ["Avg orders per active customer:", " ", _jsx("span", { className: "font-semibold text-primary", children: sum.averageOrdersPerCustomer.toFixed(2) })] }), _jsx("p", { className: "mt-2 text-body text-muted", children: retentionNote }), loyaltyEnabled && sum.tierDistribution ? (_jsxs("div", { className: "mt-3", children: [_jsx("p", { className: "text-label text-muted", children: "Tier Distribution" }), _jsx("div", { className: "mt-2 flex flex-wrap gap-2", children: Object.entries(sum.tierDistribution).map(([tier, count]) => (_jsxs("span", { className: `inline-flex items-center rounded px-2 py-0.5 text-label ${loyaltyTierClass(tier)}`, children: [tier, ": ", count] }, tier))) })] })) : null, loyaltyEnabled ? (_jsxs("div", { className: "mt-3 grid grid-cols-2 gap-2", children: [_jsxs("div", { className: "rounded border border-border p-2", children: [_jsx("p", { className: "text-label text-muted", children: "Points Earned (period)" }), _jsx("p", { className: "text-heading font-semibold text-primary", children: formatCompactInt(sum.totalPointsEarnedInPeriod ?? 0) })] }), _jsxs("div", { className: "rounded border border-border p-2", children: [_jsx("p", { className: "text-label text-muted", children: "Points Redeemed (period)" }), _jsx("p", { className: "text-heading font-semibold text-primary", children: formatCompactInt(sum.totalPointsRedeemedInPeriod ?? 0) })] })] })) : null] }), _jsx(Card, { className: "p-4 shadow-soft", children: _jsxs(Table, { columnTemplate: loyaltyEnabled ? COLS : COLS_NO_LOYALTY, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Customer" }), _jsx(TableCell, { children: "Mobile" }), _jsx(TableCell, { className: "text-right", children: "Orders" }), _jsx(TableCell, { className: "text-right", children: "Total spend" }), _jsx(TableCell, { className: "text-right", children: "Avg order" }), _jsx(TableCell, { children: "Last order" }), loyaltyEnabled ? _jsx(TableCell, { children: "Tier" }) : null, _jsx(TableCell, {})] }), (q.data?.byActivity ?? []).map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "font-medium", children: r.customerName }), _jsx(TableCell, { className: "tabular-nums text-muted", children: r.customerMobile || "—" }), _jsx(TableCell, { className: "text-right", children: r.orderCount }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.totalSpend) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.averageOrderValue) }), _jsx(TableCell, { className: "text-muted", children: format(parseISO(`${r.lastOrderDate}T12:00:00`), "d MMM yyyy") }), loyaltyEnabled ? (_jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", className: "text-label capitalize", children: r.loyaltyTier || "—" }) })) : null, _jsx(TableCell, { children: r.isNewInPeriod ?
                                                            _jsx(Badge, { variant: "success", className: "text-label", children: "New" })
                                                            : null })] }, r.customerId)))] }) })] }) })] }));
}
