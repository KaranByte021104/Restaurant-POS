import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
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
import { cn } from "../../lib/cn";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { ShiftListResponse, ShiftReportItem } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { downloadShiftReportPdf, shiftReportPdfErrorMessage } from "../../lib/shiftReportPdf";

type RegisterRow = { id: string; name: string };
type StaffRow = { id: string; fullName: string };

const COLS =
  "minmax(88px,1fr) minmax(88px,1fr) minmax(120px,1fr) minmax(120px,1fr) 72px minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr) minmax(72px,1fr)";

export function ShiftReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [registerId, setRegisterId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [pdfShiftId, setPdfShiftId] = useState<string | null>(null);

  const fk = useMemo(() => JSON.stringify({ registerId, staffId }), [registerId, staffId]);

  const list = useQuery({
    queryKey: outletId ? queryKeys.reports.shift(outletId, apiParams.dateFrom, apiParams.dateTo, fk) : ["r", "sh", "none"],
    queryFn: async () => {
      const res = await api.get<ShiftListResponse>("/reports/shift", {
        params: {
          ...apiParams,
          page,
          pageSize,
          registerId: registerId || undefined,
          staffId: staffId || undefined,
        },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const chartQ = useQuery({
    queryKey: outletId
      ? [...queryKeys.reports.shift(outletId, apiParams.dateFrom, apiParams.dateTo, fk), "chart20"]
      : ["r", "sh", "chart", "none"],
    queryFn: async () => {
      const res = await api.get<ShiftListResponse>("/reports/shift", {
        params: {
          ...apiParams,
          page: 1,
          pageSize: 20,
          registerId: registerId || undefined,
          staffId: staffId || undefined,
        },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const registers = useQuery({
    queryKey: queryKeys.settings.registers.list,
    queryFn: async () => {
      const res = await api.get<RegisterRow[]>("/settings/registers");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const staff = useQuery({
    queryKey: queryKeys.settings.staff.list,
    queryFn: async () => {
      const res = await api.get<StaffRow[]>("/settings/staff");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const chartRows = useMemo(() => {
    const slice = [...(chartQ.data?.items ?? [])].sort(
      (a, b) => parseISO(b.startedAt).getTime() - parseISO(a.startedAt).getTime(),
    );
    return slice.slice(0, 20).map((s) => ({
      label: format(parseISO(s.startedAt), "dd MMM HH:mm"),
      sales: s.totalSales,
    }));
  }, [chartQ.data]);

  const truncated = (chartQ.data?.total ?? 0) > 20;

  const metrics = useMemo(() => {
    let sales = 0;
    let varSum = 0;
    for (const s of items) {
      sales += s.totalSales;
      if (s.cashVariance != null) varSum += Math.abs(s.cashVariance);
    }
    return {
      sales,
      avg: items.length ? sales / items.length : 0,
      varSum,
    };
  }, [items]);

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/shift", `shifts-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, {
        ...apiParams,
        registerId: registerId || undefined,
        staffId: staffId || undefined,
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

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Shift report"
      description="Closed and open shifts overlapping the selected range."
      dateRange={range}
      onDateRangeChange={(v) => {
        setRange(v);
        setPage(1);
      }}
      onExport={onExport}
      isExporting={exporting}
      extraControls={
        <div className="flex flex-wrap gap-3">
          <div>
            <span className="text-label text-muted">Register</span>
            <select
              className="mt-1 block w-44 rounded-lg border border-border bg-card px-2 py-1.5 text-body"
              value={registerId}
              onChange={(e) => {
                setRegisterId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              {(registers.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="text-label text-muted">Staff</span>
            <select
              className="mt-1 block w-44 rounded-lg border border-border bg-card px-2 py-1.5 text-body"
              value={staffId}
              onChange={(e) => {
                setStaffId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              {(staff.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </div>
        </div>
      }
    >
      {list.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : list.isError ? (
        <p className="text-body text-danger">Could not load report.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Shifts (in range)" value={String(total)} />
            <MetricCard label="Sales (page)" value={formatCurrency(metrics.sales)} />
            <MetricCard label="Avg sales / shift (page)" value={formatCurrency(metrics.avg)} />
            <MetricCard label="Σ |cash variance| (page)" value={formatCurrency(metrics.varSum)} />
          </div>

          <Card className="p-4 shadow-soft">
            <ReportChart type="bar" data={chartRows} xKey="label" yTickMoney bars={[{ dataKey: "sales", name: "Sales", fill: reportChartPalette.accent }]} />
            {truncated ? <p className="mt-2 text-label text-muted">Showing 20 most recent shifts on the chart.</p> : null}
          </Card>

          <Table columnTemplate={COLS}>
            <TableRow header>
              <TableCell>Register</TableCell>
              <TableCell>Staff</TableCell>
              <TableCell>Start</TableCell>
              <TableCell>End</TableCell>
              <TableCell>Duration</TableCell>
              <TableCell className="text-right">Open</TableCell>
              <TableCell className="text-right">Close</TableCell>
              <TableCell className="text-right">Var</TableCell>
              <TableCell className="text-right">Sales</TableCell>
              <TableCell className="text-right">Orders</TableCell>
              <TableCell className="text-right">Cash</TableCell>
              <TableCell className="text-right">Card</TableCell>
              <TableCell className="text-right">UPI</TableCell>
              <TableCell className="text-right">Tips</TableCell>
            </TableRow>
            {items.map((s: ShiftReportItem) => (
              <Fragment key={s.shiftId}>
                <TableRow className="cursor-pointer" onClick={() => setExpanded((x) => (x === s.shiftId ? null : s.shiftId))}>
                  <TableCell>{s.registerName}</TableCell>
                  <TableCell>{s.staffName}</TableCell>
                  <TableCell className="text-muted">{format(parseISO(s.startedAt), "dd MMM HH:mm")}</TableCell>
                  <TableCell className="text-muted">{s.endedAt ? format(parseISO(s.endedAt), "dd MMM HH:mm") : "—"}</TableCell>
                  <TableCell>{s.duration} min</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(s.openingFloat)}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.closingFloat != null ? formatCurrency(s.closingFloat) : "—"}</TableCell>
                  <TableCell
                    className={cn(
                      "text-right tabular-nums",
                      s.cashVariance == null ? "" : s.cashVariance < 0 ? "text-danger" : "text-success",
                    )}
                  >
                    {s.cashVariance != null ? formatCurrency(s.cashVariance) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatCurrency(s.totalSales)}</TableCell>
                  <TableCell className="text-right">{s.totalOrders}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(s.totalCash)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(s.totalCard)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(s.totalUPI)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(s.totalTips)}</TableCell>
                </TableRow>
                {expanded === s.shiftId ? (
                  <TableRow>
                    <TableCell colSpan={14} className="bg-surface/50 p-4">
                      <p className="text-body text-muted">
                        Other modes: {formatCurrency(s.totalOtherModes)} · Discount {formatCurrency(s.totalDiscount)} · Tax{" "}
                        {formatCurrency(s.totalTax)}
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="mt-2"
                        disabled={!s.endedAt}
                        loading={pdfShiftId === s.shiftId}
                        onClick={() => {
                          if (!s.endedAt) return;
                          setPdfShiftId(s.shiftId);
                          void downloadShiftReportPdf(s.shiftId)
                            .catch((e) => emitToast(shiftReportPdfErrorMessage(e)))
                            .finally(() => setPdfShiftId(null));
                        }}
                      >
                        Download shift report PDF
                      </Button>
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            ))}
          </Table>

          {total > 0 ? (
            <div className="flex items-center justify-center gap-4">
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
        </>
      )}
    </ReportLayout>
  </>
  );
}
