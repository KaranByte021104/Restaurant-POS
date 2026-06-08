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
import { useAuthStore } from "../../stores/auth";
import type { DailySalesResponse } from "../../types/reports";
import { Spinner } from "../../components/ui/Spinner";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const COLS =
  "100px 72px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(72px,0.8fr) minmax(72px,0.8fr) minmax(72px,0.8fr)";

export function DailySalesReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams, previousPeriodParams } = useReportDateRange();
  const [exporting, setExporting] = useState(false);

  const main = useQuery({
    queryKey: outletId
      ? queryKeys.reports.dailySales(outletId, apiParams.dateFrom, apiParams.dateTo)
      : ["reports", "daily", "none"],
    queryFn: async () => {
      const res = await api.get<DailySalesResponse>("/reports/daily-sales", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const prev = useQuery({
    queryKey: outletId
      ? queryKeys.reports.dailySales(outletId, previousPeriodParams.dateFrom, previousPeriodParams.dateTo)
      : ["reports", "daily", "prev", "none"],
    queryFn: async () => {
      const res = await api.get<DailySalesResponse>("/reports/daily-sales", { params: previousPeriodParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const trends = useMemo(() => {
    const c = main.data?.summary;
    const p = prev.data?.summary;
    if (!c || !p) {
      return { sales: null, orders: null, aov: null, disc: null, tax: null } as const;
    }
    return {
      sales: pctChange(c.totalSales, p.totalSales),
      orders: pctChange(c.totalOrders, p.totalOrders),
      aov: pctChange(c.averageOrderValue, p.averageOrderValue),
      disc: pctChange(c.totalDiscount, p.totalDiscount),
      tax: pctChange(c.totalTax, p.totalTax),
    };
  }, [main.data, prev.data]);

  const lineData = useMemo(
    () =>
      (main.data?.daily ?? []).map((d) => ({
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
        totalSales: d.totalSales,
        dine_in: d.byServiceMode.dine_in,
        takeaway: d.byServiceMode.takeaway,
      })),
    [main.data],
  );

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/daily-sales", `daily-sales-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  const s = main.data?.summary;
  const peak = s?.peakDay ?? null;

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Daily sales"
      description="Sales and orders by day for the selected range. Peak day is highlighted."
      dateRange={range}
      onDateRangeChange={setRange}
      onExport={onExport}
      isExporting={exporting}
    >
      {main.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : main.isError || !s ? (
        <p className="text-body text-danger">Could not load report.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <MetricCard label="Total sales" value={formatCurrency(s.totalSales)} trend={trends.sales != null ? { pct: trends.sales } : null} />
            <MetricCard label="Total orders" value={formatCompactInt(s.totalOrders)} trend={trends.orders != null ? { pct: trends.orders } : null} />
            <MetricCard label="Avg order value" value={formatCurrency(s.averageOrderValue)} trend={trends.aov != null ? { pct: trends.aov } : null} />
            <MetricCard label="Total discount" value={formatCurrency(s.totalDiscount)} trend={trends.disc != null ? { pct: trends.disc } : null} />
            <MetricCard label="Total tax" value={formatCurrency(s.totalTax)} trend={trends.tax != null ? { pct: trends.tax } : null} />
          </div>

          <Card className="p-4 shadow-soft">
            <ReportChart
              type="line"
              data={lineData}
              xKey="date"
              yTickMoney
              lines={[
                { dataKey: "totalSales", name: "Total sales", stroke: reportChartPalette.accent },
                { dataKey: "dine_in", name: "Dine-in", stroke: reportChartPalette.success },
                { dataKey: "takeaway", name: "Takeaway", stroke: reportChartPalette.warning },
              ]}
            />
          </Card>

          <Table columnTemplate={COLS}>
            <TableRow header>
              <TableCell>Date</TableCell>
              <TableCell>Orders</TableCell>
              <TableCell className="text-right">Sales</TableCell>
              <TableCell className="text-right">Discount</TableCell>
              <TableCell className="text-right">Tax</TableCell>
              <TableCell className="text-right">Add. chg.</TableCell>
              <TableCell className="text-right">AOV</TableCell>
              <TableCell className="text-right">Dine-in</TableCell>
              <TableCell className="text-right">Takeaway</TableCell>
              <TableCell className="text-right">Delivery</TableCell>
            </TableRow>
            {(main.data?.daily ?? []).map((d) => (
              <TableRow
                key={d.date}
                className={cn(
                  d.totalOrders === 0 && "text-muted",
                  peak && d.date === peak && "border-l-2 border-accent",
                )}
              >
                <TableCell>{format(parseISO(`${d.date}T12:00:00`), "dd MMM yyyy")}</TableCell>
                <TableCell>{d.totalOrders}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.totalSales)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.totalDiscount)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.totalTax)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.totalAdditionalCharges)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.averageOrderValue)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.byServiceMode.dine_in)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.byServiceMode.takeaway)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(d.byServiceMode.delivery)}</TableCell>
              </TableRow>
            ))}
            <TableRow className="font-medium text-primary">
              <TableCell>Total</TableCell>
              <TableCell>{s.totalOrders}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCurrency(s.totalSales)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCurrency(s.totalDiscount)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCurrency(s.totalTax)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCurrency(s.totalAdditionalCharges)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCurrency(s.averageOrderValue)}</TableCell>
              <TableCell colSpan={3} />
            </TableRow>
          </Table>
        </>
      )}
    </ReportLayout>
  </>
  );
}
