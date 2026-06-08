import { BackButton } from '../../components/ui/BackButton';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Filter, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { ReceiptDetailBody } from "../../components/receipts/ReceiptDetailBody";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { SlideOver } from "../../components/ui/SlideOver";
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
import type { InvoicesListResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const COLS = "minmax(120px,1.2fr) minmax(140px,1fr) 100px minmax(100px,1fr) minmax(100px,1.2fr) minmax(88px,0.8fr)";

type StaffRow = { id: string; fullName: string };

function channelLabel(mode: string) {
  if (mode === "dine_in") return "Dine-in";
  if (mode === "takeaway") return "Takeaway";
  if (mode === "delivery") return "Delivery";
  return mode;
}

export function InvoicesReportPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const { range, setRange, apiParams } = useReportDateRange();
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [exporting, setExporting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);

  const [serviceMode, setServiceMode] = useState<string>("");
  const [paymentMode, setPaymentMode] = useState("");
  const [staffId, setStaffId] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");

  const filterKey = useMemo(
    () => JSON.stringify({ serviceMode, paymentMode, staffId, minAmount, maxAmount }),
    [serviceMode, paymentMode, staffId, minAmount, maxAmount],
  );

  const list = useQuery({
    queryKey: outletId
      ? queryKeys.reports.invoices(outletId, apiParams.dateFrom, apiParams.dateTo, filterKey)
      : ["r", "inv", "none"],
    queryFn: async () => {
      const res = await api.get<InvoicesListResponse>("/reports/invoices", {
        params: {
          ...apiParams,
          page,
          pageSize,
          serviceMode: serviceMode || undefined,
          paymentMode: paymentMode || undefined,
          staffId: staffId || undefined,
          minAmount: minAmount.trim() || undefined,
          maxAmount: maxAmount.trim() || undefined,
        },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const staffQ = useQuery({
    queryKey: queryKeys.settings.staff.list,
    queryFn: async () => {
      const res = await api.get<StaffRow[]>("/settings/staff");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (serviceMode) n++;
    if (paymentMode) n++;
    if (staffId) n++;
    if (minAmount.trim()) n++;
    if (maxAmount.trim()) n++;
    return n;
  }, [serviceMode, paymentMode, staffId, minAmount, maxAmount]);

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv("/reports/invoices", `invoices-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, {
        ...apiParams,
        serviceMode: serviceMode || undefined,
        paymentMode: paymentMode || undefined,
        staffId: staffId || undefined,
        minAmount: minAmount.trim() || undefined,
        maxAmount: maxAmount.trim() || undefined,
      });
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const revenue = items.reduce((s, r) => s + r.totalAmount, 0);

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Invoices"
      description="Invoice-level listing with optional filters."
      dateRange={range}
      onDateRangeChange={(v) => {
        setRange(v);
        setPage(1);
      }}
      onExport={onExport}
      isExporting={exporting}
      extraControls={
        <div className="flex w-full flex-col gap-3">
          <Button type="button" variant="secondary" size="sm" className="w-fit gap-2" onClick={() => setFiltersOpen((o) => !o)}>
            <Filter className="h-4 w-4" />
            Filters
            {activeFilterCount > 0 ? (
              <Badge variant="neutral" className="min-w-[1.25rem] justify-center">
                {activeFilterCount}
              </Badge>
            ) : null}
          </Button>
          {filtersOpen ? (
            <div className="flex flex-wrap gap-3 rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap gap-2">
                <span className="w-full text-label text-muted">Service mode</span>
                {["", "dine_in", "takeaway", "delivery"].map((v) => (
                  <Button
                    key={v || "all"}
                    type="button"
                    size="sm"
                    variant={serviceMode === v ? "primary" : "secondary"}
                    onClick={() => {
                      setServiceMode(v);
                      setPage(1);
                    }}
                  >
                    {v ? channelLabel(v) : "All"}
                  </Button>
                ))}
              </div>
              <div>
                <label className="text-label text-muted">Payment mode</label>
                <select
                  className="mt-1 block w-40 rounded-lg border border-border bg-card px-2 py-1.5 text-body"
                  value={paymentMode}
                  onChange={(e) => {
                    setPaymentMode(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="upi">UPI</option>
                  <option value="wallet">Wallet</option>
                  <option value="bnpl">BNPL</option>
                  <option value="voucher">Voucher</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="text-label text-muted">Staff</label>
                <select
                  className="mt-1 block w-48 rounded-lg border border-border bg-card px-2 py-1.5 text-body"
                  value={staffId}
                  onChange={(e) => {
                    setStaffId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All</option>
                  {(staffQ.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <Input label="Min amount" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} className="w-28" />
                <Input label="Max amount" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} className="w-28" />
              </div>
            </div>
          ) : null}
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
          <div className="space-y-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard label="Total invoices (range)" value={String(total)} />
              <MetricCard label="Revenue (this page)" value={formatCurrency(revenue)} />
              <MetricCard label="Avg invoice (this page)" value={formatCurrency(items.length ? revenue / items.length : 0)} />
              <MetricCard label="Refunded invoices" value="—" />
            </div>
            <p className="text-label text-muted">
              Revenue metrics above use the current table page only. Export CSV includes the full date range.
            </p>
          </div>

          <Table columnTemplate={COLS}>
            <TableRow header>
              <TableCell>Bill number</TableCell>
              <TableCell>Created at</TableCell>
              <TableCell>Channel</TableCell>
              <TableCell>Payment</TableCell>
              <TableCell>Customer mobile</TableCell>
              <TableCell className="text-right">Total</TableCell>
            </TableRow>
            {items.map((row) => (
              <TableRow key={row.orderId}>
                <TableCell>
                  <button
                    type="button"
                    className="font-medium text-accent hover:underline"
                    onClick={() => setDetailOrderId(row.orderId)}
                  >
                    {row.invoiceNumber ?? "—"}
                  </button>
                </TableCell>
                <TableCell className="text-muted">{format(parseISO(row.createdAt), "dd MMM yyyy, HH:mm")}</TableCell>
                <TableCell>
                  <Badge variant="neutral">{channelLabel(row.serviceMode)}</Badge>
                </TableCell>
                <TableCell className="truncate text-muted" title={row.paymentModes}>
                  {row.paymentModes || "—"}
                </TableCell>
                <TableCell className="text-muted">{row.customerMobile ?? "—"}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatCurrency(row.totalAmount)}</TableCell>
              </TableRow>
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

          <SlideOver isOpen={Boolean(detailOrderId)} onClose={() => setDetailOrderId(null)} title="Receipt detail" className="max-w-lg">
            {detailOrderId ? (
              <ReceiptDetailBody
                orderId={detailOrderId}
                outletId={outletId}
                onRefunded={() => {
                  void list.refetch();
                  void queryClient.invalidateQueries({ queryKey: ["reports"] });
                }}
              />
            ) : null}
          </SlideOver>
        </>
      )}
    </ReportLayout>
  </>
  );
}
