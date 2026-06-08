import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, startOfMonth, subMonths } from "date-fns";
import { BarChart3, Bell, Mail, Receipt, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ReportChart, reportChartPalette } from "../reports/ReportChart";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Spinner } from "../ui/Spinner";
import { Table, TableCell, TableRow } from "../ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { useRelativeTime } from "../../hooks/useRelativeTime";
import { useAuthStore } from "../../stores/auth";
import { DashboardOwnerRealtimeSync } from "./DashboardOwnerRealtimeSync";
function tabToApiPeriod(tab) {
    if (tab === "all_registers" || tab === "today")
        return "today";
    return tab;
}
function tabCacheKey(tab) {
    return tab;
}
function sumOtherModes(pay) {
    return (pay.wallet ?? 0) + (pay.bnpl ?? 0) + (pay.voucher ?? 0);
}
function OverviewMetricCard({ icon: Icon, label, value, }) {
    return (_jsxs("div", { className: "flex items-center gap-4 rounded-xl border border-border/60 bg-card px-4 py-4 shadow-sm", children: [_jsx("div", { className: "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent", children: _jsx(Icon, { className: "h-6 w-6", strokeWidth: 1.75 }) }), _jsxs("div", { className: "min-w-0 flex-1 text-right", children: [_jsx("p", { className: "text-label text-muted", children: label }), _jsx("p", { className: "mt-0.5 truncate text-xl font-semibold tabular-nums text-primary", children: value })] })] }));
}
function ActivityRow({ item }) {
    const rel = useRelativeTime(item.timestamp);
    const dot = item.eventType === "payment" ? "bg-blue-500"
        : item.eventType === "inventory" || item.eventType === "alert" ? "bg-amber-500"
            : "bg-emerald-600";
    return (_jsxs("div", { className: "flex gap-3 border-b border-border/50 py-2.5 last:border-0", children: [_jsx("span", { className: `mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot}`, "aria-hidden": true }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-body text-primary", children: item.description }), _jsxs("div", { className: "mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-muted", children: [item.outletName ? _jsx("span", { children: item.outletName }) : null, item.outletName ? _jsx("span", { "aria-hidden": true, children: "\u00B7" }) : null, _jsx("span", { children: rel })] })] })] }));
}
export function OwnerDashboardView() {
    const navigate = useNavigate();
    const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
    const setOutletOverride = useAuthStore((s) => s.setOutletIdOverride);
    const [summaryTab, setSummaryTab] = useState("all_registers");
    const summaryPeriodKey = tabCacheKey(summaryTab);
    const apiPeriod = tabToApiPeriod(summaryTab);
    const overviewQ = useQuery({
        queryKey: queryKeys.dashboardOverview(merchantId),
        queryFn: async () => {
            const res = await api.get("/owner/dashboard/overview");
            return res.data;
        },
        enabled: Boolean(merchantId),
        staleTime: 30_000,
    });
    const summaryQ = useQuery({
        queryKey: queryKeys.dashboardSummary(merchantId, summaryPeriodKey),
        queryFn: async () => {
            const res = await api.get("/owner/dashboard/summary", {
                params: { period: apiPeriod },
            });
            return res.data;
        },
        enabled: Boolean(merchantId),
        staleTime: 0,
        refetchOnMount: "always",
        refetchOnWindowFocus: true,
    });
    const chartQ = useQuery({
        queryKey: queryKeys.dashboardChart(merchantId),
        queryFn: async () => {
            const res = await api.get("/owner/dashboard/chart");
            return res.data;
        },
        enabled: Boolean(merchantId),
        staleTime: 10 * 60_000,
    });
    const topQ = useQuery({
        queryKey: queryKeys.dashboardTopProducts(merchantId),
        queryFn: async () => {
            const res = await api.get("/owner/dashboard/top-products");
            return res.data;
        },
        enabled: Boolean(merchantId),
        staleTime: 5 * 60_000,
    });
    const activityQ = useQuery({
        queryKey: queryKeys.dashboardActivity(merchantId),
        queryFn: async () => {
            const res = await api.get("/owner/dashboard/activity");
            return res.data;
        },
        enabled: Boolean(merchantId),
        refetchInterval: 60_000,
        staleTime: 30_000,
    });
    const outletsQ = useQuery({
        queryKey: queryKeys.dashboardOutletsStatus(merchantId),
        queryFn: async () => {
            const res = await api.get("/owner/dashboard/outlets-status");
            return res.data;
        },
        enabled: Boolean(merchantId),
        staleTime: 60_000,
    });
    const barData = useMemo(() => {
        const rows = chartQ.data?.byDay ?? [];
        const todayKey = format(new Date(), "yyyy-MM-dd");
        const thisMonth = format(startOfMonth(new Date()), "yyyy-MM");
        const lastMonth = format(startOfMonth(subMonths(new Date(), 1)), "yyyy-MM");
        const filtered = rows.filter((d) => {
            if (summaryTab === "all_registers")
                return true;
            if (summaryTab === "today")
                return d.date === todayKey;
            if (summaryTab === "yesterday")
                return d.date === format(new Date(Date.now() - 86_400_000), "yyyy-MM-dd");
            if (summaryTab === "this_month")
                return d.date.startsWith(thisMonth);
            if (summaryTab === "last_month")
                return d.date.startsWith(lastMonth);
            return true;
        });
        return filtered.map((d) => ({
            day: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
            totalSales: d.totalSales,
        }));
    }, [chartQ.data?.byDay, summaryTab]);
    const tabs = [
        { id: "all_registers", label: "All Registers" },
        { id: "today", label: "Today" },
        { id: "yesterday", label: "Yesterday" },
        { id: "this_month", label: "This Month" },
        { id: "last_month", label: "Last Month" },
    ];
    const pay = summaryQ.data?.paymentBreakdown.current ?? {};
    const expenseCur = summaryQ.data?.expense.current ?? 0;
    const showBookings = apiPeriod === "today";
    const overviewPay = (overviewQ.data?.paymentSummary ?? {});
    const salesDisplay = summaryTab === "all_registers" || summaryTab === "today"
        ? overviewQ.data?.today.totalSalesToday ?? summaryQ.data?.sales.current ?? 0
        : summaryQ.data?.sales.current ?? 0;
    const payDisplay = summaryTab === "all_registers" || summaryTab === "today"
        ? {
            cash: Number(overviewPay.cash ?? 0),
            card: Number(overviewPay.card ?? 0),
            upi: Number(overviewPay.upi ?? 0),
            wallet: Number(overviewPay.wallet ?? 0),
            bnpl: Number(overviewPay.bnpl ?? 0),
            voucher: Number(overviewPay.voucher ?? 0),
            custom: Number(overviewPay.custom ?? 0),
        }
        : pay;
    if (!merchantId) {
        return _jsx("p", { className: "text-body text-muted", children: "Merchant context missing." });
    }
    return (_jsxs("div", { className: "space-y-4 pb-6", children: [_jsx(DashboardOwnerRealtimeSync, {}), _jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Dashboard" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Business health across all outlets." })] }), _jsxs("div", { className: "grid gap-4 lg:grid-cols-2 lg:items-start", children: [_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "owner-dashboard-overview-gradient rounded-2xl p-4 sm:p-5", children: [_jsx("p", { className: "text-label font-medium text-primary/90", children: "Daily Overview" }), overviewQ.isLoading ? (_jsx("div", { className: "flex justify-center py-12", children: _jsx(Spinner, {}) })) : overviewQ.isError ? (_jsx("p", { className: "mt-4 text-body text-danger", children: getApiErrorMessage(overviewQ.error) })) : (_jsxs("div", { className: "mt-4 space-y-3", children: [_jsx(OverviewMetricCard, { icon: BarChart3, label: "Total Sales Today", value: formatCurrency(overviewQ.data?.today.totalSalesToday ?? 0) }), _jsx(OverviewMetricCard, { icon: Receipt, label: "Total Bills Today", value: String(overviewQ.data?.today.totalBillsToday ?? 0) }), _jsx(OverviewMetricCard, { icon: Users, label: "New Customers Today", value: String(overviewQ.data?.today.newCustomersToday ?? 0) })] }))] }), _jsxs("div", { className: "space-y-2", children: [_jsx("p", { className: "text-label font-medium text-primary", children: "Outlet status" }), outletsQ.isLoading ? (_jsx("div", { className: "flex justify-center py-8", children: _jsx(Spinner, {}) })) : outletsQ.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(outletsQ.error) })) : (_jsx("div", { className: "flex gap-3 overflow-x-auto pb-1", children: (outletsQ.data ?? []).map((o) => (_jsxs("button", { type: "button", onClick: () => {
                                                setOutletOverride(o.outletId);
                                                navigate("/app/orders");
                                            }, className: "w-[220px] shrink-0 rounded-xl border border-border bg-card p-4 text-left shadow-sm transition hover:border-accent/40 hover:shadow-md", children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium text-primary", children: o.outletName }), _jsx("p", { className: "truncate text-caption text-muted", children: o.city ?? "—" })] }), _jsx("span", { className: `mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${o.isShiftOpen ? "bg-emerald-500" : "bg-muted"}`, title: o.isShiftOpen ? "Shift open" : "No shift" })] }), _jsxs("div", { className: "mt-3 flex flex-wrap items-center gap-2", children: [_jsxs(Badge, { variant: "neutral", children: [o.activeOrderCount, " active"] }), o.activeAlertCount > 0 ? (_jsxs(Badge, { variant: "danger", className: "inline-flex items-center gap-1", children: [_jsx(Bell, { className: "h-3 w-3" }), o.activeAlertCount] })) : null] }), _jsx("p", { className: "mt-3 text-sm font-semibold tabular-nums text-primary", children: formatCurrency(o.salesToday ?? 0) }), _jsx("p", { className: "mt-1 text-caption text-muted", children: o.lastActivityAt ?
                                                        _jsx(OutletLastActivity, { iso: o.lastActivityAt })
                                                        : "No recent activity" })] }, o.outletId))) }))] })] }), _jsxs(Card, { className: "p-4 sm:p-5", children: [_jsx("p", { className: "text-label font-medium text-primary", children: "Summary Details" }), _jsx("div", { className: "mt-3 flex flex-wrap gap-2 border-b border-border pb-3", children: tabs.map((t) => (_jsx("button", { type: "button", onClick: () => setSummaryTab(t.id), className: `rounded-full px-3 py-1.5 text-caption font-medium transition-colors ${summaryTab === t.id ?
                                        "bg-accent text-white"
                                        : "bg-surface text-muted hover:text-primary"}`, children: t.label }, t.id))) }), summaryQ.isLoading ? (_jsx("div", { className: "flex justify-center py-10", children: _jsx(Spinner, {}) })) : summaryQ.isError ? (_jsx("p", { className: "mt-4 text-body text-danger", children: getApiErrorMessage(summaryQ.error) })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-body", children: [_jsxs("div", { children: [_jsx("p", { className: "text-label text-muted", children: "Sales" }), _jsx("p", { className: "mt-0.5 font-semibold tabular-nums text-primary", children: formatCurrency(salesDisplay) })] }), _jsxs("div", { children: [_jsx("p", { className: "text-label text-muted", children: "Expense" }), _jsx("p", { className: "mt-0.5 font-semibold tabular-nums text-primary", children: expenseCur === 0 ? "—" : formatCurrency(expenseCur) })] }), _jsxs("div", { children: [_jsx("p", { className: "text-label text-muted", children: "Purchase" }), _jsx("p", { className: "mt-0.5 font-semibold tabular-nums text-primary", children: (summaryQ.data?.purchase.current ?? 0) === 0 ?
                                                            "—"
                                                            : formatCurrency(summaryQ.data?.purchase.current ?? 0) })] })] }), _jsx("p", { className: "mt-6 text-label font-medium text-primary", children: "Payment Summary" }), _jsxs("div", { className: "mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-caption sm:grid-cols-3", children: [_jsxs("div", { className: "flex justify-between gap-2 border-b border-border/60 py-1.5", children: [_jsx("span", { className: "text-muted", children: "Cash" }), _jsx("span", { className: "tabular-nums font-medium text-primary", children: formatCurrency(payDisplay.cash ?? 0) })] }), _jsxs("div", { className: "flex justify-between gap-2 border-b border-border/60 py-1.5", children: [_jsx("span", { className: "text-muted", children: "Card" }), _jsx("span", { className: "tabular-nums font-medium text-primary", children: formatCurrency(payDisplay.card ?? 0) })] }), _jsxs("div", { className: "flex justify-between gap-2 border-b border-border/60 py-1.5", children: [_jsx("span", { className: "text-muted", children: "UPI" }), _jsx("span", { className: "tabular-nums font-medium text-primary", children: formatCurrency(payDisplay.upi ?? 0) })] }), _jsxs("div", { className: "flex justify-between gap-2 border-b border-border/60 py-1.5", children: [_jsx("span", { className: "text-muted", children: "Other" }), _jsx("span", { className: "tabular-nums font-medium text-primary", children: formatCurrency(sumOtherModes(payDisplay)) })] }), _jsxs("div", { className: "flex justify-between gap-2 border-b border-border/60 py-1.5", children: [_jsx("span", { className: "text-muted", children: "Custom" }), _jsx("span", { className: "tabular-nums font-medium text-primary", children: formatCurrency(payDisplay.custom ?? 0) })] }), _jsxs("div", { className: "flex justify-between gap-2 border-b border-border/60 py-1.5", children: [_jsx("span", { className: "text-muted", children: "Petty Cash" }), _jsx("span", { className: "tabular-nums font-medium text-primary", children: expenseCur === 0 ? "—" : formatCurrency(expenseCur) })] }), _jsxs("div", { className: "flex justify-between gap-2 border-b border-border/60 py-1.5 sm:col-span-2", children: [_jsx("span", { className: "text-muted", children: "Today Bookings" }), _jsx("span", { className: "tabular-nums font-medium text-primary", children: showBookings ? String(overviewQ.data?.todayBookings ?? 0) : "—" })] })] }), _jsxs("p", { className: "mt-6 text-label font-medium text-primary", children: ["Sales ", summaryTab === "all_registers" ? "(last 30 days)" : `(${tabs.find((t) => t.id === summaryTab)?.label ?? ""})`] }), chartQ.isLoading ? (_jsx("div", { className: "flex justify-center py-8", children: _jsx(Spinner, {}) })) : chartQ.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(chartQ.error) })) : (_jsx("div", { className: "mt-2", children: _jsx(ReportChart, { type: "bar", data: barData, xKey: "day", bars: [{ dataKey: "totalSales", fill: reportChartPalette.accent }], yTickMoney: true, hideLegend: true }) }))] }))] })] }), _jsxs("div", { className: "grid gap-4 lg:grid-cols-2 lg:items-start", children: [_jsxs(Card, { className: "p-4 sm:p-5", children: [_jsx("p", { className: "text-label font-medium text-primary", children: "Top Selling Product" }), topQ.isLoading ? (_jsx("div", { className: "flex justify-center py-12", children: _jsx(Spinner, {}) })) : topQ.isError ? (_jsx("p", { className: "mt-4 text-body text-danger", children: getApiErrorMessage(topQ.error) })) : (topQ.data?.topProducts?.length ?? 0) === 0 && !summaryQ.data?.topSellingItem?.name ? (_jsxs("div", { className: "flex flex-col items-center justify-center py-16 text-center", children: [_jsx(Mail, { className: "h-16 w-16 text-muted/50", strokeWidth: 1 }), _jsx("p", { className: "mt-4 text-heading text-muted", children: "No data" })] })) : (_jsxs(Table, { columnTemplate: "1fr 100px", className: "mt-4", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Product Name" }), _jsx(TableCell, { className: "text-right", children: "Today Demand" })] }), (topQ.data?.topProducts?.length
                                        ? topQ.data.topProducts
                                        : summaryQ.data?.topSellingItem?.name
                                            ? [{
                                                    menuItemId: "summary-fallback",
                                                    itemName: summaryQ.data.topSellingItem.name,
                                                    categoryName: "—",
                                                    quantitySoldToday: summaryQ.data.topSellingItem.quantity,
                                                    revenueToday: 0,
                                                }]
                                            : []).map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "truncate", children: r.itemName }), _jsx(TableCell, { className: "text-right tabular-nums", children: r.quantitySoldToday })] }, r.menuItemId)))] }))] }), _jsxs(Card, { className: "flex max-h-[360px] flex-col p-4 sm:p-5", children: [_jsx("p", { className: "shrink-0 text-label font-medium text-primary", children: "Recent Activity" }), activityQ.isLoading ? (_jsx("div", { className: "flex flex-1 items-center justify-center py-12", children: _jsx(Spinner, {}) })) : activityQ.isError ? (_jsx("p", { className: "mt-4 text-body text-danger", children: getApiErrorMessage(activityQ.error) })) : (_jsx("div", { className: "mt-3 min-h-0 flex-1 overflow-y-auto pr-1", children: (activityQ.data?.activity ?? []).map((item, i) => (_jsx(ActivityRow, { item: item }, `${item.timestamp}-${i}`))) }))] })] })] }));
}
function OutletLastActivity({ iso }) {
    const rel = useRelativeTime(iso);
    return _jsxs(_Fragment, { children: ["Last activity: ", rel] });
}
