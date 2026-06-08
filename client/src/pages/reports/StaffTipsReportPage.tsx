import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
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
import type { StaffTipsReportResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const TIPS_COLS = "minmax(140px,1.2fr) minmax(88px,0.8fr) minmax(88px,1fr) 88px minmax(88px,1fr)";

type StaffOpt = { id: string; fullName: string };

export function StaffTipsReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [staffId, setStaffId] = useState("");
  const [exporting, setExporting] = useState(false);

  const staffList = useQuery({
    queryKey: queryKeys.settings.staff.list,
    queryFn: async () => {
      const res = await api.get<StaffOpt[]>("/settings/staff");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const q = useQuery({
    queryKey: outletId
      ? queryKeys.reports.staffTips(outletId, apiParams.dateFrom, apiParams.dateTo, staffId)
      : ["r", "tips", "none"],
    queryFn: async () => {
      const res = await api.get<StaffTipsReportResponse>("/reports/staff-tips", {
        params: { ...apiParams, ...(staffId ? { staffId } : {}) },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const barData = useMemo(() => {
    const rows = [...(q.data?.byStaff ?? [])].sort((a, b) => b.totalTips - a.totalTips);
    const pooled = q.data?.pooledTotal ?? 0;
    const out = rows.map((r) => ({ name: r.staffName, tips: r.totalTips }));
    if (pooled > 0) out.push({ name: "Pooled", tips: pooled });
    return out;
  }, [q.data]);

  const lineByDay = useMemo(
    () =>
      (q.data?.byDay ?? []).map((d) => ({
        date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
        pooled: d.pooled,
        attributed: d.attributed,
      })),
    [q.data?.byDay],
  );

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/staff-tips", `staff-tips-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, {
        ...apiParams,
        ...(staffId ? { staffId } : {}),
      });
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

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Staff tips"
      description="Tips attributed to staff vs pooled, for the selected range."
      dateRange={range}
      onDateRangeChange={setRange}
      onExport={onExport}
      isExporting={exporting}
      extraControls={
        <div>
          <span className="text-label text-muted">Staff</span>
          <select
            className="mt-1 block w-52 rounded-lg border border-border bg-card px-2 py-1.5 text-body"
            value={staffId}
            onChange={(e) => setStaffId(e.target.value)}
          >
            <option value="">All staff</option>
            {(staffList.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {q.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : q.isError || !sum ? (
        <p className="text-body text-danger">Could not load report.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Grand total tips" value={formatCurrency(sum.grandTotalTips)} />
            <MetricCard label="Pooled tips" value={formatCurrency(sum.pooledTips)} />
            <MetricCard label="Attributed tips" value={formatCurrency(sum.attributedTips)} />
            <MetricCard label="Staff receiving tips" value={formatCompactInt(q.data?.byStaff?.length ?? 0)} />
          </div>

          <Card className="p-4 shadow-soft">
            <ReportChart
              type="barHorizontal"
              data={barData}
              yKey="name"
              xKey="tips"
              fill={reportChartPalette.accent}
              xTickMoney
            />
          </Card>

          <Card className="p-4 shadow-soft">
            <Table columnTemplate={TIPS_COLS}>
              <TableRow header>
                <TableCell>Staff name</TableCell>
                <TableCell>Role</TableCell>
                <TableCell className="text-right">Total tips</TableCell>
                <TableCell className="text-right">Tip count</TableCell>
                <TableCell className="text-right">Avg / order</TableCell>
              </TableRow>
              {(q.data?.byStaff ?? []).map((r) => (
                <TableRow key={r.staffId}>
                  <TableCell>{r.staffName}</TableCell>
                  <TableCell className="capitalize text-muted">{r.role.replace(/_/g, " ")}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatCurrency(r.totalTips)}</TableCell>
                  <TableCell className="text-right">{r.tipCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.averageTipPerOrder)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-surface/50 text-muted">
                <TableCell>Pooled (unattributed)</TableCell>
                <TableCell>—</TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(q.data?.pooledTotal ?? 0)}</TableCell>
                <TableCell className="text-right">—</TableCell>
                <TableCell className="text-right">—</TableCell>
              </TableRow>
            </Table>
          </Card>

          <Card className="p-4 shadow-soft">
            <h2 className="mb-2 text-heading font-semibold text-primary">Daily tips</h2>
            <ReportChart
              type="line"
              data={lineByDay}
              xKey="date"
              yTickMoney
              lines={[
                { dataKey: "attributed", name: "Attributed", stroke: reportChartPalette.success },
                { dataKey: "pooled", name: "Pooled", stroke: reportChartPalette.muted },
              ]}
            />
          </Card>
        </>
      )}
    </ReportLayout>
  </>
  );
}
