import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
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
import type { TaxesResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const RATE_COLS = "minmax(100px,1fr) minmax(88px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(88px,1fr)";
const DAY_COLS = "100px minmax(100px,1fr) minmax(88px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(88px,1fr)";

export function TaxesReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: outletId ? queryKeys.reports.taxes(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "tax", "none"],
    queryFn: async () => {
      const res = await api.get<TaxesResponse>("/reports/taxes", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const taxableTotal = useMemo(
    () => (q.data?.byRate ?? []).reduce((s, r) => s + r.taxableAmount, 0),
    [q.data],
  );

  const barData = useMemo(
    () =>
      (q.data?.byRate ?? []).map((r) => ({
        rate: r.slabLabel,
        CGST: r.cgstAmount,
        SGST: r.sgstAmount,
        IGST: r.igstAmount,
      })),
    [q.data],
  );

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/taxes", `taxes-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
      title="Taxes (GST)"
      description="GST collected by slab for the selected period."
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <MetricCard label="Total taxable" value={formatCurrency(taxableTotal)} />
            <MetricCard label="Total CGST" value={formatCurrency(s.totalCgst)} />
            <MetricCard label="Total SGST" value={formatCurrency(s.totalSgst)} />
            <MetricCard label="Total IGST" value={formatCurrency(s.totalIgst)} />
            <MetricCard label="Total tax" value={formatCurrency(s.totalTax)} />
          </div>

          <p className="text-label text-muted">
            This report reflects GST collected on completed orders within the selected period. Verify with your CA before filing.
          </p>

          <Card className="p-4 shadow-soft">
            <ReportChart
              type="bar"
              data={barData}
              xKey="rate"
              yTickMoney
              bars={[
                { dataKey: "CGST", name: "CGST", fill: reportChartPalette.accent },
                { dataKey: "SGST", name: "SGST", fill: reportChartPalette.success },
                { dataKey: "IGST", name: "IGST", fill: reportChartPalette.warning },
              ]}
            />
          </Card>

          <h2 className="text-heading font-semibold text-primary">By rate</h2>
          <Table columnTemplate={RATE_COLS}>
            <TableRow header>
              <TableCell>Rate</TableCell>
              <TableCell className="text-right">Taxable</TableCell>
              <TableCell className="text-right">CGST</TableCell>
              <TableCell className="text-right">SGST</TableCell>
              <TableCell className="text-right">IGST</TableCell>
              <TableCell className="text-right">Total tax</TableCell>
            </TableRow>
            {(q.data?.byRate ?? []).map((r) => (
              <TableRow key={r.slabLabel}>
                <TableCell>{r.slabLabel}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(r.taxableAmount)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(r.cgstAmount)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(r.sgstAmount)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(r.igstAmount)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(r.totalTax)}</TableCell>
              </TableRow>
            ))}
          </Table>

          <h2 className="text-heading font-semibold text-primary">By day</h2>
          <Table columnTemplate={DAY_COLS}>
            <TableRow header>
              <TableCell>Date</TableCell>
              <TableCell>Rate</TableCell>
              <TableCell className="text-right">Taxable</TableCell>
              <TableCell className="text-right">CGST</TableCell>
              <TableCell className="text-right">SGST</TableCell>
              <TableCell className="text-right">IGST</TableCell>
              <TableCell className="text-right">Total tax</TableCell>
            </TableRow>
            {(q.data?.byDay ?? []).flatMap((day) =>
              day.byRate.map((r) => (
                <TableRow key={`${day.date}-${r.slabLabel}`}>
                  <TableCell>{day.date}</TableCell>
                  <TableCell>{r.slabLabel}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.taxableAmount)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.cgstAmount)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.sgstAmount)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.igstAmount)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.totalTax)}</TableCell>
                </TableRow>
              )),
            )}
          </Table>
        </>
      )}
    </ReportLayout>
  </>
  );
}
