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
import type { DailySalesResponse } from "../../types/reports";

function MetricCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof BarChart3;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-card px-4 py-4 shadow-sm">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1 text-right">
        <p className="text-label text-muted">{label}</p>
        <p className="mt-0.5 text-lg font-semibold tabular-nums text-primary">{value}</p>
      </div>
    </div>
  );
}

export function StaffDashboardView() {
  const outletId = useEffectiveOutletId();
  const outletName = useAuthStore((s) => s.outletName);
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const canViewReports = usePermission("can_view_reports");

  const dailyQ = useQuery({
    queryKey: outletId ? queryKeys.reports.dailySales(outletId, todayStr, todayStr) : ["dash", "staff", "none"],
    queryFn: async () => {
      const res = await api.get<DailySalesResponse>("/reports/daily-sales", {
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
    return <p className="text-body text-muted">Select an outlet to continue.</p>;
  }

  const summary = canViewReports ? dailyQ.data?.summary : undefined;

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="text-title font-semibold text-primary">Dashboard</h1>
        <p className="mt-1 text-body text-muted">
          Today at <span className="font-medium text-primary">{outletName ?? "your outlet"}</span>
        </p>
      </div>

      {!canViewReports ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard icon={BarChart3} label="Total Sales Today" value="—" />
          <MetricCard icon={Receipt} label="Total Bills Today" value="—" />
          <MetricCard icon={Users} label="New Customers Today" value="—" />
        </div>
      ) : dailyQ.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : dailyQ.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(dailyQ.error)}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard icon={BarChart3} label="Total Sales Today" value={formatCurrency(summary?.totalSales ?? 0)} />
          <MetricCard icon={Receipt} label="Total Bills Today" value={String(summary?.totalOrders ?? 0)} />
          <MetricCard icon={Users} label="New Customers Today" value={String(summary?.newCustomers ?? 0)} />
        </div>
      )}
    </div>
  );
}
