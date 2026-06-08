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
import type {
  OwnerActivityResponse,
  OwnerDashboardChart,
  OwnerDashboardOverview,
  OwnerDashboardSummary,
  OwnerOutletStatusRow,
  OwnerTopProductsResponse,
} from "../../types/ownerDashboard";
import { DashboardOwnerRealtimeSync } from "./DashboardOwnerRealtimeSync";

type SummaryTabId = "all_registers" | "today" | "yesterday" | "this_month" | "last_month";

function tabToApiPeriod(tab: SummaryTabId): "today" | "yesterday" | "this_month" | "last_month" {
  if (tab === "all_registers" || tab === "today") return "today";
  return tab;
}

function tabCacheKey(tab: SummaryTabId): string {
  return tab;
}

function sumOtherModes(pay: Record<string, number>): number {
  return (pay.wallet ?? 0) + (pay.bnpl ?? 0) + (pay.voucher ?? 0);
}

function OverviewMetricCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof BarChart3;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border/60 bg-card px-4 py-4 shadow-sm">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
        <Icon className="h-6 w-6" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1 text-right">
        <p className="text-label text-muted">{label}</p>
        <p className="mt-0.5 truncate text-xl font-semibold tabular-nums text-primary">{value}</p>
      </div>
    </div>
  );
}

function ActivityRow({ item }: { item: OwnerActivityResponse["activity"][number] }) {
  const rel = useRelativeTime(item.timestamp);
  const dot =
    item.eventType === "payment" ? "bg-blue-500"
    : item.eventType === "inventory" || item.eventType === "alert" ? "bg-amber-500"
    : "bg-emerald-600";
  return (
    <div className="flex gap-3 border-b border-border/50 py-2.5 last:border-0">
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-body text-primary">{item.description}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-muted">
          {item.outletName ? <span>{item.outletName}</span> : null}
          {item.outletName ? <span aria-hidden>·</span> : null}
          <span>{rel}</span>
        </div>
      </div>
    </div>
  );
}

export function OwnerDashboardView() {
  const navigate = useNavigate();
  const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
  const setOutletOverride = useAuthStore((s) => s.setOutletIdOverride);
  const [summaryTab, setSummaryTab] = useState<SummaryTabId>("all_registers");

  const summaryPeriodKey = tabCacheKey(summaryTab);
  const apiPeriod = tabToApiPeriod(summaryTab);

  const overviewQ = useQuery({
    queryKey: queryKeys.dashboardOverview(merchantId),
    queryFn: async () => {
      const res = await api.get<OwnerDashboardOverview>("/owner/dashboard/overview");
      return res.data;
    },
    enabled: Boolean(merchantId),
    staleTime: 30_000,
  });

  const summaryQ = useQuery({
    queryKey: queryKeys.dashboardSummary(merchantId, summaryPeriodKey),
    queryFn: async () => {
      const res = await api.get<OwnerDashboardSummary>("/owner/dashboard/summary", {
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
      const res = await api.get<OwnerDashboardChart>("/owner/dashboard/chart");
      return res.data;
    },
    enabled: Boolean(merchantId),
    staleTime: 10 * 60_000,
  });

  const topQ = useQuery({
    queryKey: queryKeys.dashboardTopProducts(merchantId),
    queryFn: async () => {
      const res = await api.get<OwnerTopProductsResponse>("/owner/dashboard/top-products");
      return res.data;
    },
    enabled: Boolean(merchantId),
    staleTime: 5 * 60_000,
  });

  const activityQ = useQuery({
    queryKey: queryKeys.dashboardActivity(merchantId),
    queryFn: async () => {
      const res = await api.get<OwnerActivityResponse>("/owner/dashboard/activity");
      return res.data;
    },
    enabled: Boolean(merchantId),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const outletsQ = useQuery({
    queryKey: queryKeys.dashboardOutletsStatus(merchantId),
    queryFn: async () => {
      const res = await api.get<OwnerOutletStatusRow[]>("/owner/dashboard/outlets-status");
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
      if (summaryTab === "all_registers") return true;
      if (summaryTab === "today") return d.date === todayKey;
      if (summaryTab === "yesterday") return d.date === format(new Date(Date.now() - 86_400_000), "yyyy-MM-dd");
      if (summaryTab === "this_month") return d.date.startsWith(thisMonth);
      if (summaryTab === "last_month") return d.date.startsWith(lastMonth);
      return true;
    });
    return filtered.map((d) => ({
      day: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
      totalSales: d.totalSales,
    }));
  }, [chartQ.data?.byDay, summaryTab]);

  const tabs: { id: SummaryTabId; label: string }[] = [
    { id: "all_registers", label: "All Registers" },
    { id: "today", label: "Today" },
    { id: "yesterday", label: "Yesterday" },
    { id: "this_month", label: "This Month" },
    { id: "last_month", label: "Last Month" },
  ];

  const pay = summaryQ.data?.paymentBreakdown.current ?? {};
  const expenseCur = summaryQ.data?.expense.current ?? 0;
  const showBookings = apiPeriod === "today";
  const overviewPay = (overviewQ.data?.paymentSummary ?? {}) as Record<string, number>;
  const salesDisplay =
    summaryTab === "all_registers" || summaryTab === "today"
      ? overviewQ.data?.today.totalSalesToday ?? summaryQ.data?.sales.current ?? 0
      : summaryQ.data?.sales.current ?? 0;
  const payDisplay =
    summaryTab === "all_registers" || summaryTab === "today"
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
    return <p className="text-body text-muted">Merchant context missing.</p>;
  }

  return (
    <div className="space-y-4 pb-6">
      <DashboardOwnerRealtimeSync />

      <div>
        <h1 className="text-title font-semibold text-primary">Dashboard</h1>
        <p className="mt-1 text-body text-muted">Business health across all outlets.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <div className="owner-dashboard-overview-gradient rounded-2xl p-4 sm:p-5">
            <p className="text-label font-medium text-primary/90">Daily Overview</p>
            {overviewQ.isLoading ? (
              <div className="flex justify-center py-12">
                <Spinner />
              </div>
            ) : overviewQ.isError ? (
              <p className="mt-4 text-body text-danger">{getApiErrorMessage(overviewQ.error)}</p>
            ) : (
              <div className="mt-4 space-y-3">
                <OverviewMetricCard
                  icon={BarChart3}
                  label="Total Sales Today"
                  value={formatCurrency(overviewQ.data?.today.totalSalesToday ?? 0)}
                />
                <OverviewMetricCard
                  icon={Receipt}
                  label="Total Bills Today"
                  value={String(overviewQ.data?.today.totalBillsToday ?? 0)}
                />
                <OverviewMetricCard
                  icon={Users}
                  label="New Customers Today"
                  value={String(overviewQ.data?.today.newCustomersToday ?? 0)}
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-label font-medium text-primary">Outlet status</p>
            {outletsQ.isLoading ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : outletsQ.isError ? (
              <p className="text-body text-danger">{getApiErrorMessage(outletsQ.error)}</p>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {(outletsQ.data ?? []).map((o) => (
                  <button
                    key={o.outletId}
                    type="button"
                    onClick={() => {
                      setOutletOverride(o.outletId);
                      navigate("/app/orders");
                    }}
                    className="w-[220px] shrink-0 rounded-xl border border-border bg-card p-4 text-left shadow-sm transition hover:border-accent/40 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-primary">{o.outletName}</p>
                        <p className="truncate text-caption text-muted">{o.city ?? "—"}</p>
                      </div>
                      <span
                        className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${o.isShiftOpen ? "bg-emerald-500" : "bg-muted"}`}
                        title={o.isShiftOpen ? "Shift open" : "No shift"}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">{o.activeOrderCount} active</Badge>
                      {o.activeAlertCount > 0 ? (
                        <Badge variant="danger" className="inline-flex items-center gap-1">
                          <Bell className="h-3 w-3" />
                          {o.activeAlertCount}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-3 text-sm font-semibold tabular-nums text-primary">
                      {formatCurrency(o.salesToday ?? 0)}
                    </p>
                    <p className="mt-1 text-caption text-muted">
                      {o.lastActivityAt ?
                        <OutletLastActivity iso={o.lastActivityAt} />
                      : "No recent activity"}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <Card className="p-4 sm:p-5">
          <p className="text-label font-medium text-primary">Summary Details</p>
          <div className="mt-3 flex flex-wrap gap-2 border-b border-border pb-3">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSummaryTab(t.id)}
                className={`rounded-full px-3 py-1.5 text-caption font-medium transition-colors ${
                  summaryTab === t.id ?
                    "bg-accent text-white"
                  : "bg-surface text-muted hover:text-primary"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {summaryQ.isLoading ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : summaryQ.isError ? (
            <p className="mt-4 text-body text-danger">{getApiErrorMessage(summaryQ.error)}</p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-body">
                <div>
                  <p className="text-label text-muted">Sales</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-primary">
                    {formatCurrency(salesDisplay)}
                  </p>
                </div>
                <div>
                  <p className="text-label text-muted">Expense</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-primary">
                    {expenseCur === 0 ? "—" : formatCurrency(expenseCur)}
                  </p>
                </div>
                <div>
                  <p className="text-label text-muted">Purchase</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-primary">
                    {(summaryQ.data?.purchase.current ?? 0) === 0 ?
                      "—"
                    : formatCurrency(summaryQ.data?.purchase.current ?? 0)}
                  </p>
                </div>
              </div>

              <p className="mt-6 text-label font-medium text-primary">Payment Summary</p>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-caption sm:grid-cols-3">
                <div className="flex justify-between gap-2 border-b border-border/60 py-1.5">
                  <span className="text-muted">Cash</span>
                  <span className="tabular-nums font-medium text-primary">{formatCurrency(payDisplay.cash ?? 0)}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-border/60 py-1.5">
                  <span className="text-muted">Card</span>
                  <span className="tabular-nums font-medium text-primary">{formatCurrency(payDisplay.card ?? 0)}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-border/60 py-1.5">
                  <span className="text-muted">UPI</span>
                  <span className="tabular-nums font-medium text-primary">{formatCurrency(payDisplay.upi ?? 0)}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-border/60 py-1.5">
                  <span className="text-muted">Other</span>
                  <span className="tabular-nums font-medium text-primary">
                    {formatCurrency(sumOtherModes(payDisplay))}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-border/60 py-1.5">
                  <span className="text-muted">Custom</span>
                  <span className="tabular-nums font-medium text-primary">{formatCurrency(payDisplay.custom ?? 0)}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-border/60 py-1.5">
                  <span className="text-muted">Petty Cash</span>
                  <span className="tabular-nums font-medium text-primary">
                    {expenseCur === 0 ? "—" : formatCurrency(expenseCur)}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-border/60 py-1.5 sm:col-span-2">
                  <span className="text-muted">Today Bookings</span>
                  <span className="tabular-nums font-medium text-primary">
                    {showBookings ? String(overviewQ.data?.todayBookings ?? 0) : "—"}
                  </span>
                </div>
              </div>

              <p className="mt-6 text-label font-medium text-primary">
                Sales {summaryTab === "all_registers" ? "(last 30 days)" : `(${tabs.find((t) => t.id === summaryTab)?.label ?? ""})`}
              </p>
              {chartQ.isLoading ? (
                <div className="flex justify-center py-8">
                  <Spinner />
                </div>
              ) : chartQ.isError ? (
                <p className="text-body text-danger">{getApiErrorMessage(chartQ.error)}</p>
              ) : (
                <div className="mt-2">
                  <ReportChart
                    type="bar"
                    data={barData}
                    xKey="day"
                    bars={[{ dataKey: "totalSales", fill: reportChartPalette.accent }]}
                    yTickMoney
                    hideLegend
                  />
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card className="p-4 sm:p-5">
          <p className="text-label font-medium text-primary">Top Selling Product</p>
          {topQ.isLoading ? (
            <div className="flex justify-center py-12">
              <Spinner />
            </div>
          ) : topQ.isError ? (
            <p className="mt-4 text-body text-danger">{getApiErrorMessage(topQ.error)}</p>
          ) : (topQ.data?.topProducts?.length ?? 0) === 0 && !summaryQ.data?.topSellingItem?.name ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Mail className="h-16 w-16 text-muted/50" strokeWidth={1} />
              <p className="mt-4 text-heading text-muted">No data</p>
            </div>
          ) : (
            <Table columnTemplate="1fr 100px" className="mt-4">
              <TableRow header>
                <TableCell>Product Name</TableCell>
                <TableCell className="text-right">Today Demand</TableCell>
              </TableRow>
              {(topQ.data?.topProducts?.length
                ? topQ.data.topProducts
                : summaryQ.data?.topSellingItem?.name
                  ? [{
                      menuItemId: "summary-fallback",
                      itemName: summaryQ.data.topSellingItem.name,
                      categoryName: "—",
                      quantitySoldToday: summaryQ.data.topSellingItem.quantity,
                      revenueToday: 0,
                    }]
                  : []
              ).map((r) => (
                <TableRow key={r.menuItemId}>
                  <TableCell className="truncate">{r.itemName}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.quantitySoldToday}</TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </Card>

        <Card className="flex max-h-[360px] flex-col p-4 sm:p-5">
          <p className="shrink-0 text-label font-medium text-primary">Recent Activity</p>
          {activityQ.isLoading ? (
            <div className="flex flex-1 items-center justify-center py-12">
              <Spinner />
            </div>
          ) : activityQ.isError ? (
            <p className="mt-4 text-body text-danger">{getApiErrorMessage(activityQ.error)}</p>
          ) : (
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
              {(activityQ.data?.activity ?? []).map((item, i) => (
                <ActivityRow key={`${item.timestamp}-${i}`} item={item} />
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function OutletLastActivity({ iso }: { iso: string }) {
  const rel = useRelativeTime(iso);
  return <>Last activity: {rel}</>;
}
