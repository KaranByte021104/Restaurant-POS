import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { usePreferences } from "../../hooks/usePreferences";
import { format, parseISO } from "date-fns";
import { useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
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
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { CustomersReportResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { loyaltyTierClass } from "../../constants/loyalty";

const COLS =
  "minmax(120px,1.2fr) minmax(100px,1fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(100px,1fr) 88px 72px";
const COLS_NO_LOYALTY =
  "minmax(120px,1.2fr) minmax(100px,1fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) 72px";

export function CustomersReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: outletId ? queryKeys.reports.customers(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "cust", "none"],
    queryFn: async () => {
      const res = await api.get<CustomersReportResponse>("/reports/customers", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });
  const { loyaltyEnabled } = usePreferences();

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/customers", `customers-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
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
  const retention = q.data?.retention;
  const retentionNote =
    retention?.retentionRate != null ?
      `${retention.retentionRate.toFixed(1)}% of customers who ordered in the previous period also ordered again in this range (${retention.customersFromPreviousPeriod} eligible).`
    : "Retention compares this range to the previous period; not enough overlap to compute a rate yet.";

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Customers"
      description="Spend and activity by customer for the selected range."
      dateRange={range}
      onDateRangeChange={setRange}
      onExport={onExport}
      isExporting={exporting}
    >
      {q.isLoading ?
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      : q.isError || !sum ?
        <p className="text-body text-danger">Could not load report.</p>
      : <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total customers" value={formatCompactInt(sum.totalCustomers)} />
            <MetricCard label="New in period" value={formatCompactInt(sum.newCustomers)} />
            <MetricCard label="Returning in period" value={formatCompactInt(sum.returningCustomers)} />
            <MetricCard
              label="Top spender"
              value={
                sum.topSpender ? `${sum.topSpender.name} · ${formatCurrency(sum.topSpender.totalSpend)}` : "—"
              }
            />
            {loyaltyEnabled ? (
              <MetricCard label="Total Points Outstanding" value={formatCompactInt(sum.totalLoyaltyPointsOutstanding ?? 0)} />
            ) : null}
          </div>

          <Card className="p-4 shadow-soft">
            <p className="text-body text-muted">
              Avg orders per active customer:{" "}
              <span className="font-semibold text-primary">{sum.averageOrdersPerCustomer.toFixed(2)}</span>
            </p>
            <p className="mt-2 text-body text-muted">{retentionNote}</p>
            {loyaltyEnabled && sum.tierDistribution ? (
              <div className="mt-3">
                <p className="text-label text-muted">Tier Distribution</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.entries(sum.tierDistribution).map(([tier, count]) => (
                    <span key={tier} className={`inline-flex items-center rounded px-2 py-0.5 text-label ${loyaltyTierClass(tier)}`}>
                      {tier}: {count}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {loyaltyEnabled ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded border border-border p-2">
                  <p className="text-label text-muted">Points Earned (period)</p>
                  <p className="text-heading font-semibold text-primary">{formatCompactInt(sum.totalPointsEarnedInPeriod ?? 0)}</p>
                </div>
                <div className="rounded border border-border p-2">
                  <p className="text-label text-muted">Points Redeemed (period)</p>
                  <p className="text-heading font-semibold text-primary">{formatCompactInt(sum.totalPointsRedeemedInPeriod ?? 0)}</p>
                </div>
              </div>
            ) : null}
          </Card>

          <Card className="p-4 shadow-soft">
            <Table columnTemplate={loyaltyEnabled ? COLS : COLS_NO_LOYALTY}>
              <TableRow header>
                <TableCell>Customer</TableCell>
                <TableCell>Mobile</TableCell>
                <TableCell className="text-right">Orders</TableCell>
                <TableCell className="text-right">Total spend</TableCell>
                <TableCell className="text-right">Avg order</TableCell>
                <TableCell>Last order</TableCell>
                {loyaltyEnabled ? <TableCell>Tier</TableCell> : null}
                <TableCell />
              </TableRow>
              {(q.data?.byActivity ?? []).map((r) => (
                <TableRow key={r.customerId}>
                  <TableCell className="font-medium">{r.customerName}</TableCell>
                  <TableCell className="tabular-nums text-muted">{r.customerMobile || "—"}</TableCell>
                  <TableCell className="text-right">{r.orderCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.totalSpend)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.averageOrderValue)}</TableCell>
                  <TableCell className="text-muted">
                    {format(parseISO(`${r.lastOrderDate}T12:00:00`), "d MMM yyyy")}
                  </TableCell>
                  {loyaltyEnabled ? (
                    <TableCell>
                      <Badge variant="neutral" className="text-label capitalize">
                        {r.loyaltyTier || "—"}
                      </Badge>
                    </TableCell>
                  ) : null}
                  <TableCell>
                    {r.isNewInPeriod ?
                      <Badge variant="success" className="text-label">
                        New
                      </Badge>
                    : null}
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </Card>
        </>
      }
    </ReportLayout>
  </>
  );
}
