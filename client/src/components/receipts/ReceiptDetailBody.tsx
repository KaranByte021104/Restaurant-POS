import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Spinner } from "../ui/Spinner";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
import { useInvoicePdfActions } from "../../hooks/useInvoicePdfActions";
import type { OrderBillPreviewResponse } from "../../types/billing";
import type { OrderDetailResponse } from "../../types/orders";
import type { OrderPaymentsResponse, PaymentRecord } from "../../types/payments";

function refundableOnPayment(p: PaymentRecord): number {
  const ref = (p.refunds ?? []).reduce((s, r) => s + r.amount, 0);
  return Math.round((p.amount - ref) * 100) / 100;
}

function isManagerRole(role: string) {
  return role === "manager" || role === "owner";
}

export function ReceiptDetailBody({
  orderId,
  outletId,
  onRefunded,
}: {
  orderId: string;
  outletId: string;
  onRefunded: () => void;
}) {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.user?.role ?? "");
  const canRefund = isManagerRole(role);

  const [expandPid, setExpandPid] = useState<string | null>(null);
  const [refundAmt, setRefundAmt] = useState("");
  const [refundMode, setRefundMode] = useState<"cash" | "original_mode" | "store_credit">("cash");
  const [refundReason, setRefundReason] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: queryKeys.orders.detail(orderId),
    queryFn: async () => {
      const res = await api.get<OrderDetailResponse>(`/orders/${orderId}`);
      return res.data;
    },
  });

  const billQuery = useQuery({
    queryKey: queryKeys.orders.bill(orderId),
    queryFn: async () => {
      const res = await api.get<OrderBillPreviewResponse>(`/orders/${orderId}/bill`);
      return res.data;
    },
  });

  const paymentsQuery = useQuery({
    queryKey: queryKeys.orders.payments(orderId),
    queryFn: async () => {
      const res = await api.get<OrderPaymentsResponse>(`/payments/${orderId}`);
      return res.data;
    },
  });

  const invoiceReady = detailQuery.data?.status === "completed" && Boolean(detailQuery.data?.gstInvoiceNumber);
  const invoicePdf = useInvoicePdfActions(orderId, { prefetch: invoiceReady });

  const refundMutation = useMutation({
    mutationFn: async (payload: { paymentId: string; body: Record<string, unknown> }) => {
      await api.post(`/payments/${payload.paymentId}/refund`, payload.body);
    },
    onSuccess: () => {
      void paymentsQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.invoiceData(orderId) });
      onRefunded();
      setExpandPid(null);
      setRefundAmt("");
      setRefundReason("");
      setManagerPin("");
      setPinError(null);
      emitToast("Refund processed", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const order = detailQuery.data;
  const bill = billQuery.data?.bill;
  const payments = paymentsQuery.data?.payments ?? [];

  const submitRefund = async (paymentId: string, maxRef: number) => {
    const amt = parseFloat(refundAmt.replace(/,/g, ""));
    if (!Number.isFinite(amt) || amt <= 0) {
      emitToast("Enter refund amount.", "info");
      return;
    }
    if (amt > maxRef + 0.001) {
      emitToast("Amount exceeds refundable balance.", "info");
      return;
    }
    if (!refundReason.trim()) {
      emitToast("Reason is required.", "info");
      return;
    }
    if (managerPin.length !== 4) {
      emitToast("Enter manager PIN (4 digits).", "info");
      return;
    }
    setPinError(null);
    let authorizedBy: string | null = null;
    try {
      const res = await api.post<{ user: Record<string, unknown> }>("/auth/pin-login", {
        outlet_id: outletId,
        pin: managerPin,
      });
      const r = String(res.data.user?.role ?? "");
      if (!isManagerRole(r)) {
        setPinError("This PIN does not belong to a manager.");
        return;
      }
      const staffId = res.data.user?.staff_id;
      authorizedBy = typeof staffId === "string" ? staffId : staffId != null ? String(staffId) : null;
      if (!authorizedBy) {
        setPinError("Could not resolve staff from PIN.");
        return;
      }
    } catch (e) {
      setPinError(getApiErrorMessage(e));
      return;
    }

    refundMutation.mutate({
      paymentId,
      body: {
        refundAmount: amt,
        refundMode,
        reason: refundReason.trim(),
        authorizedBy,
      },
    });
  };

  if (detailQuery.isLoading || billQuery.isLoading || paymentsQuery.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  if (!order || !bill) {
    return <p className="text-body text-danger">Could not load receipt.</p>;
  }

  const slabRows = bill.gstSlabSummary.filter(
    (r) =>
      Math.abs(r.cgst) > 0.001 ||
      Math.abs(r.sgst) > 0.001 ||
      Math.abs(r.igst) > 0.001 ||
      Math.abs(r.cess) > 0.001,
  );

  return (
    <div className="space-y-6">
      <div>
        <p className="text-label text-muted">Invoice</p>
        <p className="text-heading font-semibold text-primary">#{order.gstInvoiceNumber ?? "—"}</p>
      </div>

      <section>
        <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Items</h3>
        <ul className="mt-2 space-y-2">
          {order.items.map((it) => (
            <li key={it.id} className="flex justify-between gap-2 text-body text-primary">
              <span>
                {it.menuItemName} ×{it.quantity}
              </span>
              <span className="tabular-nums">{formatCurrency(it.lineTotal)}</span>
            </li>
          ))}
        </ul>
      </section>

      {order.discounts.length > 0 ? (
        <section>
          <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Discounts</h3>
          <ul className="mt-2 space-y-1">
            {order.discounts.map((d) => (
              <li key={d.id} className="flex justify-between text-body text-danger">
                <span>{d.label}</span>
                <span>−{formatCurrency(d.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Tax</h3>
        <ul className="mt-2 space-y-1 text-label text-muted">
          {slabRows.map((row) => (
            <li key={row.slabLabel} className="flex justify-between">
              <span>{row.slabLabel}</span>
              <span>
                {row.igst > 0.001
                  ? `IGST ${formatCurrency(row.igst)}`
                  : `CGST ${formatCurrency(row.cgst)} · SGST ${formatCurrency(row.sgst)}`}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between text-body text-primary">
          <span>Tax total</span>
          <span>{formatCurrency(bill.taxAmount)}</span>
        </p>
      </section>

      <section>
        <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Payments</h3>
        <ul className="mt-2 space-y-3">
          {payments
            .filter((p) => !p.isTip)
            .map((p) => {
              const maxR = refundableOnPayment(p);
              const isRefunded = p.status === "refunded" || maxR <= 0.001;
              const net = p.amount - (p.changeReturned ?? 0);
              return (
                <li key={p.id} className="rounded-lg border border-border bg-surface/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium capitalize text-primary">
                        {p.paymentMode.replace(/_/g, " ")}
                        {p.customModeName ? ` (${p.customModeName})` : ""}
                      </p>
                      <p className="text-label text-muted tabular-nums">
                        Tender {formatCurrency(p.amount)}
                        {p.changeReturned > 0 ? ` · Change ${formatCurrency(p.changeReturned)}` : ""} · Net{" "}
                        {formatCurrency(net)}
                      </p>
                      {p.refunds?.length ? (
                        <p className="text-label text-warning">
                          Refunded {formatCurrency(p.refunds.reduce((s, r) => s + r.amount, 0))}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {isRefunded ? <Badge variant="warning">Refunded</Badge> : null}
                      {canRefund && !p.isTip && (p.status === "completed" || p.status === "paid") && maxR > 0.001 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setExpandPid((x) => (x === p.id ? null : p.id));
                            setRefundAmt(String(maxR.toFixed(2)));
                            setRefundReason("");
                            setManagerPin("");
                            setPinError(null);
                          }}
                        >
                          Refund
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {expandPid === p.id ? (
                    <div className="mt-3 space-y-3 border-t border-border pt-3">
                      <Input
                        label="Refund amount"
                        inputMode="decimal"
                        value={refundAmt}
                        onChange={(e) => setRefundAmt(e.target.value)}
                      />
                      <div>
                        <span className="mb-1 block text-label text-muted">Refund mode</span>
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              ["cash", "Cash"],
                              ["original_mode", "Original"],
                              ["store_credit", "Store credit"],
                            ] as const
                          ).map(([v, lab]) => (
                            <Button
                              key={v}
                              type="button"
                              size="sm"
                              variant={refundMode === v ? "primary" : "secondary"}
                              onClick={() => setRefundMode(v)}
                            >
                              {lab}
                            </Button>
                          ))}
                        </div>
                      </div>
                      <Input label="Reason (required)" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
                      <Input
                        label="Manager PIN"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={managerPin}
                        onChange={(e) => setManagerPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      />
                      {pinError ? <p className="text-body text-danger">{pinError}</p> : null}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          loading={refundMutation.isPending}
                          onClick={() => void submitRefund(p.id, maxR)}
                        >
                          Process refund
                        </Button>
                        <button
                          type="button"
                          className="text-body text-muted hover:text-primary"
                          onClick={() => setExpandPid(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
        </ul>
      </section>

      {invoiceReady ? (
        <section className="border-t border-border pt-4">
          <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Invoice PDF</h3>
          <div className="mt-2 flex flex-col gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto"
              loading={invoicePdf.isGeneratingClient}
              disabled={invoicePdf.isDownloadingServer}
              onClick={() =>
                void invoicePdf.downloadClientPdf().catch((e) => emitToast(getApiErrorMessage(e)))
              }
            >
              Download invoice
            </Button>
            <button
              type="button"
              className="w-full text-left text-label text-muted underline-offset-2 hover:text-accent hover:underline sm:w-auto disabled:opacity-50"
              disabled={invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer}
              onClick={() =>
                void invoicePdf.downloadServerPdf().catch((e) => emitToast(getApiErrorMessage(e)))
              }
            >
              {invoicePdf.isDownloadingServer ? "Downloading…" : "Get PDF from server"}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
