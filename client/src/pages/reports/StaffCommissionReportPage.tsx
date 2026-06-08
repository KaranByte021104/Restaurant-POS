import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { StaffCommissionReportResponse, StaffCommissionRow } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type StaffRow = {
  id: string;
  fullName: string;
  commission_type: string | null;
  commission_value: number | null;
};

const COLS =
  "minmax(120px,1.2fr) minmax(88px,0.9fr) 100px minmax(72px,0.8fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(100px,1fr)";

function commissionTypeLabel(row: StaffCommissionRow) {
  const t = row.commissionType.toLowerCase();
  if (t.includes("percent") || t === "%" || t === "pct") return "percentage" as const;
  return "flat" as const;
}

export function StaffCommissionReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [exporting, setExporting] = useState(false);

  const staffConfigured = useQuery({
    queryKey: queryKeys.settings.staff.list,
    queryFn: async () => {
      const res = await api.get<StaffRow[]>("/settings/staff");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const q = useQuery({
    queryKey: outletId ? queryKeys.reports.staffCommission(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "sc", "none"],
    queryFn: async () => {
      const res = await api.get<StaffCommissionReportResponse>("/reports/staff-commission", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const configuredCount = useMemo(
    () =>
      (staffConfigured.data ?? []).filter(
        (s) => s.commission_type === "percentage" || s.commission_type === "flat",
      ).length,
    [staffConfigured.data],
  );

  const dualData = useMemo(
    () =>
      (q.data?.byStaff ?? []).map((r) => ({
        name: r.staffName,
        sales: r.totalSales,
        commission: r.commissionEarned,
      })),
    [q.data?.byStaff],
  );

  const totals = useMemo(() => {
    const rows = q.data?.byStaff ?? [];
    return {
      orders: rows.reduce((s, r) => s + r.totalOrders, 0),
      sales: rows.reduce((s, r) => s + r.totalSales, 0),
      commission: rows.reduce((s, r) => s + r.commissionEarned, 0),
    };
  }, [q.data?.byStaff]);

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/staff-commission", `staff-commission-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
  const highest = sum?.highestEarner;

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Staff commission"
      description="Sales and commission earned per team member for the selected range."
      dateRange={range}
      onDateRangeChange={setRange}
      onExport={onExport}
      isExporting={exporting}
    >
      {q.isLoading || staffConfigured.isLoading ?
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      : q.isError || !sum ?
        <p className="text-body text-danger">Could not load report.</p>
      : <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total commission payout" value={formatCurrency(sum.totalCommissionPayout)} />
            <MetricCard
              label="Highest earner"
              value={highest ? `${highest.name} · ${formatCurrency(highest.amount)}` : "—"}
            />
            <MetricCard label="Staff with commission configured" value={formatCompactInt(configuredCount)} />
            <MetricCard label="Staff in report (with sales)" value={formatCompactInt(q.data?.byStaff?.length ?? 0)} />
          </div>

          <Card className="p-4 shadow-soft">
            {configuredCount === 0 ?
              <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center">
                <p className="max-w-md text-body text-muted">
                  No staff have commission configured. Set up commission in Staff Settings.
                </p>
                <Link
                  to="/app/settings/staff"
                  className="text-body font-medium text-accent underline-offset-2 hover:underline"
                >
                  Go to Staff Settings
                </Link>
              </div>
            : dualData.length === 0 ?
              <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 text-body text-muted">
                <p>No commission-eligible sales in this period.</p>
                <Link to="/app/settings/staff" className="font-medium text-accent underline-offset-2 hover:underline">
                  Go to Staff Settings
                </Link>
              </div>
            : <ReportChart
                type="dualAxisBar"
                data={dualData}
                xKey="name"
                left={{ dataKey: "sales", name: "Total sales", fill: reportChartPalette.muted }}
                right={{ dataKey: "commission", name: "Commission", fill: reportChartPalette.accent }}
                leftMoney
                rightMoney
              />
            }
          </Card>

          {configuredCount > 0 ?
            <Card className="p-4 shadow-soft">
              <Table columnTemplate={COLS}>
                <TableRow header>
                  <TableCell>Staff name</TableCell>
                  <TableCell>Role</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell className="text-right">Rate / amount</TableCell>
                  <TableCell className="text-right">Orders</TableCell>
                  <TableCell className="text-right">Sales</TableCell>
                  <TableCell className="text-right">Commission</TableCell>
                </TableRow>
                {(q.data?.byStaff ?? []).map((r) => {
                  const kind = commissionTypeLabel(r);
                  return (
                    <TableRow key={r.staffId}>
                      <TableCell>{r.staffName}</TableCell>
                      <TableCell className="capitalize text-muted">{r.role.replace(/_/g, " ")}</TableCell>
                      <TableCell>
                        <Badge variant="neutral" className="text-label capitalize">
                          {kind === "percentage" ? "%" : "Flat"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {kind === "percentage" ? `${r.commissionValue}%` : formatCurrency(r.commissionValue)}
                      </TableCell>
                      <TableCell className="text-right">{r.totalOrders}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(r.totalSales)}</TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-medium tabular-nums",
                          r.commissionEarned > 0 ? "text-success" : "text-muted",
                        )}
                      >
                        {formatCurrency(r.commissionEarned)}
                      </TableCell>
                    </TableRow>
                  );
                })}
                <TableRow className="bg-surface/60 font-medium">
                  <TableCell colSpan={4}>Totals</TableCell>
                  <TableCell className="text-right">{totals.orders}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(totals.sales)}</TableCell>
                  <TableCell className="text-right tabular-nums text-success">{formatCurrency(totals.commission)}</TableCell>
                </TableRow>
              </Table>
            </Card>
          : null}
        </>
      }
    </ReportLayout>
  </>
  );
}
