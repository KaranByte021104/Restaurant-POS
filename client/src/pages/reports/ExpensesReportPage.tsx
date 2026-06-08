import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { groupSmallSlices } from "../../lib/chartUtils";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { usePaginatedData } from "../../hooks/usePaginatedData";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { ExpensesReportResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const CAT_COLS = "minmax(120px,1.2fr) 100px minmax(88px,1fr) 88px";
const TX_COLS = "minmax(120px,1fr) minmax(100px,0.9fr) minmax(140px,1.2fr) minmax(88px,0.8fr) minmax(100px,1fr) minmax(88px,0.8fr)";

const PIE_COLORS = [
  reportChartPalette.accent,
  reportChartPalette.success,
  reportChartPalette.warning,
  reportChartPalette.danger,
  reportChartPalette.muted,
  "hsl(200 60% 45%)",
  "hsl(280 35% 50%)",
];

export function ExpensesReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: outletId ? queryKeys.reports.expenses(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "exp", "none"],
    queryFn: async () => {
      const res = await api.get<ExpensesReportResponse>("/reports/expenses", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const items = q.data?.transactions.items ?? [];
  const { page, setPage, totalPages, slice, resetPage } = usePaginatedData(items, 20);

  useEffect(() => {
    resetPage();
  }, [apiParams.dateFrom, apiParams.dateTo, resetPage]);

  const pieData = useMemo(() => {
    const raw = (q.data?.byCategory ?? []).map((c) => ({ name: c.category, value: c.totalAmount }));
    return groupSmallSlices(raw, 7);
  }, [q.data?.byCategory]);

  const lineByDay = useMemo(
    () =>
      (q.data?.byDay ?? []).map((d) => ({
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
        total: d.totalExpenses,
      })),
    [q.data?.byDay],
  );

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/expenses", `expenses-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  const s = q.data?.summary;

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Expenses"
      description="Petty cash spending by category and day for the selected range."
      dateRange={range}
      onDateRangeChange={setRange}
      onExport={onExport}
      isExporting={exporting}
    >
      {q.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : q.isError || !s ? (
        <p className="text-body text-danger">Could not load report.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total expenses" value={formatCurrency(s.totalExpenses)} />
            <MetricCard label="Average per day" value={formatCurrency(s.averagePerDay)} />
            <MetricCard
              label="Highest spending day"
              value={s.highestDay ? format(parseISO(`${s.highestDay.date}T12:00:00`), "d MMM yyyy") : "—"}
            />
            <MetricCard label="Most used category" value={s.mostUsedCategory ?? "—"} />
          </div>

          <Card className="p-4 shadow-soft">
            <ReportChart type="pie" data={pieData} colors={PIE_COLORS} legendPosition="right" />
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-4 shadow-soft">
              <h2 className="text-heading font-semibold text-primary">By category</h2>
              <Table className="mt-3" columnTemplate={CAT_COLS}>
                <TableRow header>
                  <TableCell>Category</TableCell>
                  <TableCell className="text-right">Count</TableCell>
                  <TableCell className="text-right">Total</TableCell>
                  <TableCell className="text-right">%</TableCell>
                </TableRow>
                {(q.data?.byCategory ?? []).map((c) => (
                  <TableRow key={c.category}>
                    <TableCell>{c.category}</TableCell>
                    <TableCell className="text-right">{c.transactionCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(c.totalAmount)}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.percentageOfTotal.toFixed(1)}%</TableCell>
                  </TableRow>
                ))}
              </Table>
            </Card>
            <Card className="p-4 shadow-soft">
              <h2 className="text-heading font-semibold text-primary">Daily total</h2>
              <ReportChart
                type="line"
                data={lineByDay}
                xKey="date"
                yTickMoney
                lines={[{ dataKey: "total", name: "Expenses", stroke: reportChartPalette.accent }]}
              />
            </Card>
          </div>

          <Card className="p-4 shadow-soft">
            <h2 className="text-heading font-semibold text-primary">Transactions</h2>
            <Table className="mt-3" columnTemplate={TX_COLS}>
              <TableRow header>
                <TableCell>Date / time</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Description</TableCell>
                <TableCell className="text-right">Amount</TableCell>
                <TableCell>Recorded by</TableCell>
                <TableCell>Reference</TableCell>
              </TableRow>
              {slice.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="text-muted">{format(parseISO(t.recordedAt), "dd MMM yyyy, HH:mm")}</TableCell>
                  <TableCell>
                    <Badge variant="neutral">{t.category}</Badge>
                  </TableCell>
                  <TableCell>{t.description}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatCurrency(t.amount)}</TableCell>
                  <TableCell>{t.paidByName}</TableCell>
                  <TableCell className="text-muted">{t.receiptReference ?? "—"}</TableCell>
                </TableRow>
              ))}
            </Table>
            {items.length > 0 ? (
              <div className="mt-4 flex items-center justify-center gap-4">
                <Button type="button" variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <span className="text-body text-muted">
                  Page {page} of {totalPages}
                </span>
                <Button type="button" variant="ghost" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </div>
            ) : null}
          </Card>
        </>
      )}
    </ReportLayout>
  </>
  );
}
