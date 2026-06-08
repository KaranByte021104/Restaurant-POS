import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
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
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { DailyPaymentsDay, DailyPaymentsResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const MODES = ["cash", "card", "upi", "wallet", "bnpl", "voucher", "custom"] as const;

type ModeKey = (typeof MODES)[number];
type WeekOrMonthRow = DailyPaymentsResponse["weeklyBreakdown"][number];
type PaymentsRow = DailyPaymentsDay | WeekOrMonthRow;
type Granularity = "daily" | "weekly" | "monthly";

function modeAmount(row: DailyPaymentsDay, m: ModeKey): number {
  return row[m];
}

function rowPeriodLabel(row: PaymentsRow, granularity: Granularity): string {
  if (granularity === "daily") return row.date;
  return (row as WeekOrMonthRow).period;
}

const STACK_COLORS = [
  reportChartPalette.accent,
  reportChartPalette.success,
  reportChartPalette.warning,
  reportChartPalette.danger,
  reportChartPalette.muted,
  "hsl(200 60% 45%)",
  "hsl(280 35% 50%)",
];

function modeLabel(k: string) {
  return k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function DailyPaymentsReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: outletId ? queryKeys.reports.dailyPayments(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "dp", "none"],
    queryFn: async () => {
      const res = await api.get<DailyPaymentsResponse>("/reports/daily-payments", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const rows = useMemo(() => {
    const d = q.data;
    if (!d) return [];
    if (granularity === "weekly") return d.weeklyBreakdown;
    if (granularity === "monthly") return d.monthlyBreakdown;
    return d.daily;
  }, [q.data, granularity]);

  const periodKey = granularity === "daily" ? "date" : "period";

  const chartData = useMemo(() => {
    return rows.map((r) => {
      const rk = rowPeriodLabel(r, granularity);
      const o: Record<string, string | number> = { [periodKey]: rk };
      for (const m of MODES) {
        o[m] = modeAmount(r, m);
      }
      return o;
    });
  }, [rows, periodKey, granularity]);

  const stackKeys = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const m of MODES) totals[m] = 0;
    for (const r of rows) {
      for (const m of MODES) totals[m] = (totals[m] ?? 0) + modeAmount(r, m);
    }
    return MODES.filter((m) => (totals[m] ?? 0) > 0).map((m, i) => ({
      key: m,
      name: modeLabel(m),
      fill: STACK_COLORS[i % STACK_COLORS.length] ?? reportChartPalette.accent,
    }));
  }, [rows]);

  const summaryCards = useMemo(() => {
    const t: Record<string, number> = {};
    for (const m of MODES) t[m] = 0;
    for (const r of q.data?.daily ?? []) {
      for (const m of MODES) t[m] = (t[m] ?? 0) + modeAmount(r, m);
    }
    return MODES.filter((m) => (t[m] ?? 0) > 0).map((m) => ({ key: m, label: modeLabel(m), value: t[m] ?? 0 }));
  }, [q.data]);

  const colTemplate = useMemo(() => {
    const n = 1 + stackKeys.length + 1;
    return Array.from({ length: n }, () => "minmax(72px,1fr)").join(" ");
  }, [stackKeys.length]);

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv(
        "/reports/daily-payments",
        `daily-payments-${apiParams.dateFrom}-${apiParams.dateTo}.csv`,
        apiParams,
      );
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
        title="Daily payments"
        description="Stacked payment modes by day, week, or month."
        dateRange={range}
        onDateRangeChange={setRange}
        onExport={onExport}
        isExporting={exporting}
      >
        {q.isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : q.isError ? (
          <p className="text-body text-danger">Could not load report.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {(["daily", "weekly", "monthly"] as const).map((g) => (
                <Button
                  key={g}
                  type="button"
                  size="sm"
                  variant={granularity === g ? "primary" : "secondary"}
                  onClick={() => setGranularity(g)}
                >
                  {g === "daily" ? "Daily" : g === "weekly" ? "Weekly" : "Monthly"}
                </Button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {summaryCards.map((c) => (
                <MetricCard key={c.key} label={c.label} value={formatCurrency(c.value)} />
              ))}
            </div>

            <Card className="p-4 shadow-soft">
              <ReportChart type="stackedBar" data={chartData} xKey={periodKey} stackKeys={stackKeys} yTickMoney />
            </Card>

            <Table columnTemplate={colTemplate}>
              <TableRow header>
                <TableCell>{granularity === "daily" ? "Date" : "Period"}</TableCell>
                {stackKeys.map((s) => (
                  <TableCell key={s.key} className="text-right">
                    {s.name}
                  </TableCell>
                ))}
                <TableCell className="text-right">Total</TableCell>
              </TableRow>
              {rows.map((r) => {
                const key = rowPeriodLabel(r, granularity);
                const total = MODES.reduce((s, m) => s + modeAmount(r, m), 0);
                return (
                  <TableRow key={key}>
                    <TableCell>{key}</TableCell>
                    {stackKeys.map((s) => (
                      <TableCell key={s.key} className="text-right tabular-nums">
                        {formatCurrency(modeAmount(r, s.key))}
                      </TableCell>
                    ))}
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(total)}</TableCell>
                  </TableRow>
                );
              })}
            </Table>
          </>
        )}
      </ReportLayout>
    </>
  );
}

