import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useNavigate } from "react-router-dom";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Button } from "../../components/ui/Button";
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
import { useAuthStore } from "../../stores/auth";
import type { WasteReportResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const ITEM_COLS = "minmax(140px,1.4fr) 72px minmax(72px,0.9fr) minmax(88px,1fr) 88px";
const DESTRUCTIVE_FILL = "hsl(var(--danger))";

export function WasteReportPage() {
  const navigate = useNavigate();
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: outletId ? queryKeys.reports.waste(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "waste", "none"],
    queryFn: async () => {
      const res = await api.get<WasteReportResponse>("/reports/waste", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const barTop = useMemo(() => {
    const rows = [...(q.data?.byItem ?? [])].sort((a, b) => b.wastedValue - a.wastedValue).slice(0, 10);
    return rows.map((r) => ({ name: r.itemName, value: r.wastedValue }));
  }, [q.data?.byItem]);

  const lineByDay = useMemo(() => {
    const days = q.data?.byDay ?? [];
    const vals = days.map((d) => d.totalValue);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const threshold = avg * 2;
    return {
      data: days.map((d) => ({
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
        value: d.totalValue,
        _raw: d.totalValue,
        _spike: threshold > 0 && d.totalValue > threshold,
      })),
      highlightDot: (row: Record<string, unknown>) => Boolean(row._spike),
    };
  }, [q.data?.byDay]);

  const mostWasted = q.data?.byItem?.[0];

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/waste", `waste-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  const sum = q.data?.summary;
  const worst = sum?.worstDay;

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Wastage"
      description="Inventory waste by item, reason, and day for the selected range."
      dateRange={range}
      onDateRangeChange={setRange}
      onExport={onExport}
      isExporting={exporting}
      extraControls={
        <Button type="button" variant="destructive" size="sm" onClick={() => navigate("/app/inventory/wastage")}>
          Log wastage
        </Button>
      }
    >
      {q.isLoading ?
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      : q.isError || !sum ?
        <p className="text-body text-danger">Could not load report.</p>
      : <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total waste value" value={formatCurrency(sum.totalWastedValue)} />
            <MetricCard label="Items wasted (distinct)" value={formatCompactInt(sum.totalWastedItems)} />
            <MetricCard
              label="Worst day"
              value={worst ? `${worst.date} · ${formatCurrency(worst.value)}` : "—"}
            />
            <MetricCard
              label="Most wasted item"
              value={mostWasted ? `${mostWasted.itemName} · ${formatCurrency(mostWasted.wastedValue)}` : "—"}
            />
          </div>

          <Card className="border-danger/25 p-4 shadow-soft">
            <ReportChart type="barHorizontal" data={barTop} yKey="name" xKey="value" fill={DESTRUCTIVE_FILL} xTickMoney />
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-4 shadow-soft">
              <h2 className="mb-2 text-heading font-semibold text-primary">By item</h2>
              <Table columnTemplate={ITEM_COLS}>
                <TableRow header>
                  <TableCell>Item</TableCell>
                  <TableCell>Unit</TableCell>
                  <TableCell className="text-right">Qty wasted</TableCell>
                  <TableCell className="text-right">Est. value</TableCell>
                  <TableCell className="text-right">Events</TableCell>
                </TableRow>
                {(q.data?.byItem ?? []).map((r) => (
                  <TableRow key={r.inventoryItemId}>
                    <TableCell>{r.itemName}</TableCell>
                    <TableCell className="text-muted">{r.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.totalWasted}</TableCell>
                    <TableCell className="text-right tabular-nums text-danger">{formatCurrency(r.wastedValue)}</TableCell>
                    <TableCell className="text-right">{r.wastageCount}</TableCell>
                  </TableRow>
                ))}
              </Table>
            </Card>

            <Card className="p-4 shadow-soft">
              <h2 className="mb-2 text-heading font-semibold text-primary">Top reasons</h2>
              <ol className="space-y-2">
                {(q.data?.byReason ?? []).map((r, i) => (
                  <li
                    key={`${r.reason}-${i}`}
                    className="flex items-baseline justify-between gap-3 border-b border-border/60 pb-2 text-body last:border-0"
                  >
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="w-6 shrink-0 font-semibold text-muted">{i + 1}.</span>
                      <span className="min-w-0 truncate text-primary">{r.reason}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">{r.count} events</span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          <Card className="p-4 shadow-soft">
            <h2 className="mb-2 text-heading font-semibold text-primary">Daily waste value</h2>
            <ReportChart
              type="line"
              data={lineByDay.data}
              xKey="date"
              yTickMoney
              lines={[{ dataKey: "value", name: "Waste value", stroke: DESTRUCTIVE_FILL }]}
              highlightDot={lineByDay.highlightDot}
            />
          </Card>
        </>
      }
    </ReportLayout>
  </>
  );
}
