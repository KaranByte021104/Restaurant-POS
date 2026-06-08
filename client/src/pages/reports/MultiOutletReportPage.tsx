import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateRangePicker } from "../../components/ui/DateRangePicker";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { cn } from "../../lib/cn";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { MultiOutletReportResponse, MultiOutletRow } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const OUTLET_COLS =
  "minmax(140px,1.3fr) minmax(88px,0.9fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(160px,1.4fr) minmax(140px,1.2fr)";

const LINE_COLORS = [
  reportChartPalette.accent,
  reportChartPalette.success,
  reportChartPalette.warning,
  reportChartPalette.muted,
  "#8b5cf6",
  "#06b6d4",
];

function paymentMixSegments(mix: Record<string, number>) {
  const entries = Object.entries(mix)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (total <= 0) return null;
  return entries.map(([mode, v]) => ({ mode, pct: (v / total) * 100 }));
}

function PaymentMixBar({ mix }: { mix: Record<string, number> }) {
  const segs = paymentMixSegments(mix);
  if (!segs?.length) return <span className="text-label text-muted">—</span>;
  return (
    <div className="flex h-2.5 w-full max-w-[200px] overflow-hidden rounded-full bg-surface">
      {segs.map((s, i) => (
        <div
          key={s.mode}
          className="h-full min-w-[2px]"
          style={{
            width: `${s.pct}%`,
            backgroundColor: LINE_COLORS[i % LINE_COLORS.length],
          }}
          title={`${s.mode}: ${s.pct.toFixed(0)}%`}
        />
      ))}
    </div>
  );
}

export function MultiOutletReportPage() {
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.user?.role);
  const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [searchParams, setSearchParams] = useSearchParams();
  const [exporting, setExporting] = useState(false);

  const selectedOutletId = searchParams.get("outlet")?.trim() ?? "";

  useEffect(() => {
    if (role && role !== "owner") {
      emitToast("Multi-outlet reports are available to owners only.", "error");
      navigate("/app/reports", { replace: true });
    }
  }, [role, navigate]);

  const setOutletParam = (id: string) => {
    const p = new URLSearchParams(searchParams);
    if (id) p.set("outlet", id);
    else p.delete("outlet");
    setSearchParams(p, { replace: true });
  };

  const q = useQuery({
    queryKey:
      merchantId ? queryKeys.reports.multiOutlet(merchantId, apiParams.dateFrom, apiParams.dateTo) : ["r", "mo", "none"],
    queryFn: async () => {
      const res = await api.get<MultiOutletReportResponse>("/reports/multi-outlet", { params: apiParams });
      return res.data;
    },
    enabled: role === "owner" && Boolean(merchantId && outletId),
  });

  const byOutlet = q.data?.byOutlet ?? [];
  const totalOutlets = byOutlet.length;

  const top6Ids = useMemo(() => {
    const ranks = q.data?.comparison.ranks ?? [];
    return ranks.slice(0, 6).map((r) => r.outletId);
  }, [q.data?.comparison.ranks]);

  const outletMeta = useMemo(() => {
    const m = new Map<string, MultiOutletRow>();
    for (const r of byOutlet) m.set(r.outletId, r);
    return m;
  }, [byOutlet]);

  const lineSpec = useMemo(() => {
    const days = q.data?.byDay ?? [];
    const data = days.map((d) => {
      const row: Record<string, unknown> = {
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
      };
      for (const oid of top6Ids) {
        row[`s_${oid}`] = d.byOutlet[oid] ?? 0;
      }
      return row;
    });
    const lines = top6Ids.map((oid, i) => {
      const meta = outletMeta.get(oid);
      const base = LINE_COLORS[i % LINE_COLORS.length] ?? reportChartPalette.muted;
      const dim = Boolean(selectedOutletId && selectedOutletId !== oid);
      return {
        dataKey: `s_${oid}`,
        name: meta?.outletName ?? oid,
        stroke: dim ? "hsl(var(--border))" : base,
      };
    });
    return { data, lines };
  }, [q.data?.byDay, top6Ids, outletMeta, selectedOutletId]);

  const ranks = q.data?.comparison.ranks ?? [];
  const bestId = ranks[0]?.outletId;
  const leastId =
    q.data?.comparison.leastPerformingOutlet && ranks.length > 1 ? ranks[ranks.length - 1]?.outletId : undefined;

  const onExport = async () => {
    if (!merchantId) return;
    setExporting(true);
    try {
      await exportReportCsv(
        "/reports/multi-outlet",
        `multi-outlet-${apiParams.dateFrom}-${apiParams.dateTo}.csv`,
        apiParams,
      );
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  if (role !== "owner") {
    return null;
  }

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  const sum = q.data?.summary;

  return (
    <div className="mx-auto flex w-full max-w-6xl gap-4">
      <aside className="hidden w-44 shrink-0 flex-col gap-1 rounded-xl border border-border bg-card p-2 shadow-soft md:flex">
        <p className="px-2 py-1 text-label font-semibold uppercase tracking-wide text-muted">Outlets</p>
        <button
          type="button"
          onClick={() => setOutletParam("")}
          className={cn(
            "rounded-lg px-2 py-1.5 text-left text-body transition-colors",
            !selectedOutletId ? "bg-accent/15 font-medium text-primary" : "text-muted hover:bg-surface",
          )}
        >
          All
        </button>
        {byOutlet.map((o) => (
          <button
            key={o.outletId}
            type="button"
            onClick={() => setOutletParam(o.outletId)}
            className={cn(
              "rounded-lg px-2 py-1.5 text-left text-body transition-colors",
              selectedOutletId === o.outletId ? "bg-accent/15 font-medium text-primary" : "text-muted hover:bg-surface",
            )}
          >
            {o.outletName}
          </button>
        ))}
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-title font-semibold text-primary">All outlets</h1>
            <p className="mt-1 text-body text-muted">Merchant-wide performance across all active outlets.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <DateRangePicker value={range} onChange={setRange} />
            <Button type="button" variant="secondary" size="sm" loading={exporting} onClick={() => void onExport()}>
              Export CSV
            </Button>
          </div>
        </div>

        <div className="md:hidden">
          <label className="text-label text-muted">Highlight outlet</label>
          <select
            className="mt-1 block w-full max-w-xs rounded-lg border border-border bg-card px-2 py-1.5 text-body"
            value={selectedOutletId}
            onChange={(e) => setOutletParam(e.target.value)}
          >
            <option value="">All</option>
            {byOutlet.map((o) => (
              <option key={o.outletId} value={o.outletId}>
                {o.outletName}
              </option>
            ))}
          </select>
        </div>

        {q.isLoading ?
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        : q.isError || !sum ?
          <p className="text-body text-danger">Could not load report.</p>
        : <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard label="Grand total sales" value={formatCurrency(sum.grandTotalSales)} />
              <MetricCard label="Grand total orders" value={formatCompactInt(sum.grandTotalOrders)} />
              <MetricCard
                label="Best performing outlet"
                value={q.data?.comparison.bestPerformingOutlet?.name ?? "—"}
              />
              <MetricCard label="Active outlets" value={formatCompactInt(sum.activeOutlets)} />
            </div>

            <Card className="overflow-x-auto p-4 shadow-soft">
              <Table columnTemplate={OUTLET_COLS}>
                <TableRow header>
                  <TableCell>Outlet</TableCell>
                  <TableCell>City</TableCell>
                  <TableCell className="text-right">Orders</TableCell>
                  <TableCell className="text-right">Sales</TableCell>
                  <TableCell className="text-right">Avg order</TableCell>
                  <TableCell>Top item</TableCell>
                  <TableCell>Payments</TableCell>
                </TableRow>
                {byOutlet.map((r) => {
                  const isBest = r.outletId === bestId;
                  const isLeast = r.outletId === leastId && totalOutlets > 1;
                  const isPick = selectedOutletId === r.outletId;
                  return (
                    <TableRow
                      key={r.outletId}
                      className={cn(
                        isLeast ? "bg-warning/10" : null,
                        isPick ? "ring-1 ring-inset ring-accent/40" : null,
                      )}
                    >
                      <TableCell className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{r.outletName}</span>
                        {isBest ?
                          <Badge variant="success" className="text-label">
                            Best
                          </Badge>
                        : null}
                      </TableCell>
                      <TableCell className="text-muted">{r.city || "—"}</TableCell>
                      <TableCell className="text-right">{r.totalOrders}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">{formatCurrency(r.totalSales)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(r.averageOrderValue)}</TableCell>
                      <TableCell className="text-muted">
                        {r.topSellingItem ? `${r.topSellingItem.name} (${r.topSellingItem.quantity})` : "—"}
                      </TableCell>
                      <TableCell>
                        <PaymentMixBar mix={r.paymentModeBreakdown} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </Table>
            </Card>

            <Card className="p-4 shadow-soft">
              <h2 className="mb-2 text-heading font-semibold text-primary">Daily sales by outlet</h2>
              {totalOutlets > 6 ?
                <p className="mb-2 text-label text-muted">
                  Showing top 6 outlets by sales. All outlets remain in the table above.
                </p>
              : null}
              {lineSpec.lines.length === 0 ?
                <p className="text-body text-muted">No sales in this range.</p>
              : <ReportChart type="line" data={lineSpec.data} xKey="date" lines={lineSpec.lines} yTickMoney />}
            </Card>
          </>
        }
      </div>
    </div>
  );
}
