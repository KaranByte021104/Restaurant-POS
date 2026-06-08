import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { BarChart3, Receipt, Users } from "lucide-react";
import { Spinner } from "../ui/Spinner";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { usePermission } from "../../hooks/usePermission";
import { useSocketEvent } from "../../hooks/useSocketEvent";
function MetricCard({ icon: Icon, label, value, }) {
    return (_jsxs("div", { className: "flex items-center gap-4 rounded-xl border border-border bg-card px-4 py-4 shadow-sm", children: [_jsx("div", { className: "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent", children: _jsx(Icon, { className: "h-5 w-5", strokeWidth: 1.75 }) }), _jsxs("div", { className: "min-w-0 flex-1 text-right", children: [_jsx("p", { className: "text-label text-muted", children: label }), _jsx("p", { className: "mt-0.5 text-lg font-semibold tabular-nums text-primary", children: value })] })] }));
}
export function StaffDashboardView() {
    const outletId = useEffectiveOutletId();
    const outletName = useAuthStore((s) => s.outletName);
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const canViewReports = usePermission("can_view_reports");
    const dailyQ = useQuery({
        queryKey: outletId ? queryKeys.reports.dailySales(outletId, todayStr, todayStr) : ["dash", "staff", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/daily-sales", {
                params: { dateFrom: todayStr, dateTo: todayStr },
            });
            return res.data;
        },
        enabled: Boolean(outletId && canViewReports),
        staleTime: 30_000,
        refetchInterval: 30_000,
    });
    useSocketEvent("DASHBOARD_UPDATED", () => {
        void dailyQ.refetch();
    });
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to continue." });
    }
    const summary = canViewReports ? dailyQ.data?.summary : undefined;
    return (_jsxs("div", { className: "space-y-4 pb-6", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Dashboard" }), _jsxs("p", { className: "mt-1 text-body text-muted", children: ["Today at ", _jsx("span", { className: "font-medium text-primary", children: outletName ?? "your outlet" })] })] }), !canViewReports ? (_jsxs("div", { className: "grid gap-3 sm:grid-cols-3", children: [_jsx(MetricCard, { icon: BarChart3, label: "Total Sales Today", value: "\u2014" }), _jsx(MetricCard, { icon: Receipt, label: "Total Bills Today", value: "\u2014" }), _jsx(MetricCard, { icon: Users, label: "New Customers Today", value: "\u2014" })] })) : dailyQ.isLoading ? (_jsx("div", { className: "flex justify-center py-12", children: _jsx(Spinner, {}) })) : dailyQ.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(dailyQ.error) })) : (_jsxs("div", { className: "grid gap-3 sm:grid-cols-3", children: [_jsx(MetricCard, { icon: BarChart3, label: "Total Sales Today", value: formatCurrency(summary?.totalSales ?? 0) }), _jsx(MetricCard, { icon: Receipt, label: "Total Bills Today", value: String(summary?.totalOrders ?? 0) }), _jsx(MetricCard, { icon: Users, label: "New Customers Today", value: String(summary?.newCustomers ?? 0) })] }))] }));
}
