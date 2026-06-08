import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  Gift,
  Landmark,
  Plus,
  Smartphone,
  Ticket,
  Trash2,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "../ui/Button";
import { Divider } from "../ui/Divider";
import { Input } from "../ui/Input";
import { Spinner } from "../ui/Spinner";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useInvoicePdfActions } from "../../hooks/useInvoicePdfActions";
import { cn } from "../../lib/cn";
import type { OrderDetailResponse } from "../../types/orders";
import type { PaymentMode, OrderPaymentsResponse, PaymentRecord, RecordPaymentResponse } from "../../types/payments";

const MODE_TILES: { id: PaymentMode; label: string; Icon: LucideIcon }[] = [
  { id: "cash", label: "Cash", Icon: Banknote },
  { id: "card", label: "Card", Icon: CreditCard },
  { id: "upi", label: "UPI", Icon: Smartphone },
  { id: "wallet", label: "Wallet", Icon: Wallet },
  { id: "bnpl", label: "BNPL", Icon: Landmark },
  { id: "voucher", label: "Voucher", Icon: Ticket },
  { id: "custom", label: "Custom", Icon: Building2 },
];

const SPLIT_MODES: { value: PaymentMode | ""; label: string }[] = [
  { value: "", label: "Mode…" },
  ...MODE_TILES.map((m) => ({ value: m.id, label: m.label })),
];

function newSplitRow(): { key: string; mode: PaymentMode | ""; amount: string; ref: string; customName: string } {
  return { key: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, mode: "", amount: "", ref: "", customName: "" };
}

function paymentNetApplied(p: Pick<PaymentRecord, "paymentMode" | "amount" | "changeReturned">): number {
  return Math.round((p.amount - (p.changeReturned ?? 0)) * 100) / 100;
}

function isManagerRole(role: string) {
  return role === "manager" || role === "owner";
}

type PaymentPanelProps = {
  orderId: string;
  outletId: string;
  gstInvoiceNumber: string;
  orderStatus: string;
  billSubtotal: number;
};

export function PaymentPanel({ orderId, outletId, gstInvoiceNumber, orderStatus, billSubtotal }: PaymentPanelProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [splitMode, setSplitMode] = useState(false);
  const [selectedMode, setSelectedMode] = useState<PaymentMode | null>(null);
  const [amountInput, setAmountInput] = useState("");
  const [referenceInput, setReferenceInput] = useState("");
  const [customNameInput, setCustomNameInput] = useState("");
  const [splitRows, setSplitRows] = useState(() => [newSplitRow()]);
  const [splitErrors, setSplitErrors] = useState<Record<string, string>>({});
  const [tipSkipped, setTipSkipped] = useState(false);
  const [tipInput, setTipInput] = useState("");

  const paymentsQuery = useQuery({
    queryKey: queryKeys.orders.payments(orderId),
    queryFn: async () => {
      const res = await api.get<OrderPaymentsResponse>(`/payments/${orderId}`);
      return res.data;
    },
    enabled: Boolean(orderId),
  });

  const paymentsData = paymentsQuery.data;
  const remainingDue = paymentsData?.remainingBalance ?? 0;
  const nonTipPayments = useMemo(
    () => (paymentsData?.payments ?? []).filter((p) => !p.isTip),
    [paymentsData?.payments],
  );

  const hasRemainingDue = remainingDue > 0.009;
  const showPaymentForm = hasRemainingDue;
  const showCompletion = !hasRemainingDue;

  const invoicePdf = useInvoicePdfActions(orderId, { prefetch: showCompletion });

  useEffect(() => {
    if (!splitMode && showPaymentForm && selectedMode) {
      setAmountInput(String(Math.max(0, remainingDue).toFixed(2)));
    }
  }, [selectedMode, remainingDue, splitMode, showPaymentForm]);

  const cashChange = useMemo(() => {
    if (selectedMode !== "cash") return 0;
    const entered = parseFloat(amountInput.replace(/,/g, ""));
    if (!Number.isFinite(entered)) return 0;
    return Math.max(0, Math.round((entered - remainingDue) * 100) / 100);
  }, [selectedMode, amountInput, remainingDue]);

  const payMutation = useMutation({
    mutationFn: async () => {
      if (!selectedMode) throw new Error("Select a payment mode.");
      const tender = parseFloat(amountInput.replace(/,/g, ""));
      if (!Number.isFinite(tender) || tender <= 0) throw new Error("Enter a valid amount.");

      let changeReturned = 0;
      if (selectedMode === "cash") {
        if (tender > remainingDue) {
          changeReturned = Math.round((tender - remainingDue) * 100) / 100;
        }
      } else if (tender > remainingDue + 1.001) {
        throw new Error("Amount cannot exceed the balance due by more than ₹1.");
      }

      const body: Record<string, unknown> = {
        orderId,
        paymentMode: selectedMode,
        amount: tender,
        gatewayReference: referenceInput.trim() || null,
      };
      if (selectedMode === "cash") body.changeReturned = changeReturned;
      if (selectedMode === "custom") body.customModeName = customNameInput.trim() || null;

      const res = await api.post<RecordPaymentResponse>("/payments", body);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData<OrderPaymentsResponse>(queryKeys.orders.payments(orderId), (old) => {
        if (!old) {
          return {
            orderId,
            remainingBalance: data.orderStatus === "completed" ? 0 : Math.max(0, remainingDue - paymentNetApplied(data.payment)),
            payments: [data.payment],
          };
        }
        const net = paymentNetApplied(data.payment);
        const nextBal =
          data.orderStatus === "completed" ? 0 : Math.max(0, Math.round((old.remainingBalance - net) * 100) / 100);
        return {
          ...old,
          remainingBalance: nextBal,
          payments: [...old.payments, data.payment],
        };
      });
      queryClient.setQueryData<OrderDetailResponse>(queryKeys.orders.detail(orderId), (old) =>
        old ? { ...old, status: data.orderStatus } : old,
      );
      if (outletId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
      setAmountInput("");
      setReferenceInput("");
      setCustomNameInput("");
      emitToast("Payment recorded", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const splitMutation = useMutation({
    mutationFn: async () => {
      const errs: Record<string, string> = {};
      const lines: Array<{
        paymentMode: string;
        amount: number;
        gatewayReference?: string | null;
        changeReturned?: number;
        customModeName?: string | null;
      }> = [];

      for (const row of splitRows) {
        if (!row.mode) {
          errs[row.key] = "Select a mode.";
          continue;
        }
        const amt = parseFloat(row.amount.replace(/,/g, ""));
        if (!Number.isFinite(amt) || amt <= 0) {
          errs[row.key] = "Enter a positive amount.";
          continue;
        }
        if (row.mode === "custom" && !row.customName.trim()) {
          errs[row.key] = "Enter payment method name.";
          continue;
        }
        lines.push({
          paymentMode: row.mode,
          amount: amt,
          gatewayReference: row.ref.trim() || null,
          changeReturned: 0,
          customModeName: row.mode === "custom" ? row.customName.trim() : null,
        });
      }

      const target = Math.round(remainingDue * 100) / 100;
      const sumR = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
      if (Object.keys(errs).length) {
        setSplitErrors(errs);
        throw new Error("rows");
      }
      if (Math.abs(sumR - target) > 0.001) {
        setSplitErrors({});
        emitToast(`Split total (${formatCurrency(sumR)}) must equal amount due (${formatCurrency(target)}).`, "info");
        throw new Error("total");
      }

      const res = await api.post<{ payments: PaymentRecord[]; order: { status: string } | null }>("/payments/split", {
        orderId,
        payments: lines,
      });
      return res.data;
    },
    onSuccess: (data) => {
      setSplitErrors({});
      queryClient.setQueryData<OrderPaymentsResponse>(queryKeys.orders.payments(orderId), (old) => {
        const tips = (old?.payments ?? []).filter((p) => p.isTip);
        return {
          orderId,
          remainingBalance: 0,
          payments: [...tips, ...data.payments],
        };
      });
      queryClient.setQueryData<OrderDetailResponse>(queryKeys.orders.detail(orderId), (old) =>
        old ? { ...old, status: data.order?.status ?? "completed" } : old,
      );
      if (outletId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
      setSplitRows([newSplitRow()]);
      setSplitMode(false);
      emitToast("Split payment recorded", "info");
    },
    onError: (e: Error) => {
      if (e.message !== "total" && e.message !== "rows") emitToast(getApiErrorMessage(e));
    },
  });

  const tipMutation = useMutation({
    mutationFn: async (amount: number) => {
      const res = await api.post("/payments/tips", { orderId, amount });
      return res.data as { payment: PaymentRecord };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
      setTipInput("");
      emitToast("Tip recorded", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const addSplitRow = useCallback(() => {
    setSplitRows((rows) => {
      const sum = rows.reduce((s, r) => s + (parseFloat(r.amount.replace(/,/g, "")) || 0), 0);
      const left = Math.max(0, Math.round((remainingDue - sum) * 100) / 100);
      const next = newSplitRow();
      if (left > 0) next.amount = left.toFixed(2);
      return [...rows, next];
    });
  }, [remainingDue]);

  const submitSingle = () => {
    payMutation.mutate();
  };

  if (paymentsQuery.isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }

  if (paymentsQuery.isError) {
    return <p className="text-body text-danger">Could not load payments.</p>;
  }

  return (
    <div className="space-y-6">
      {showPaymentForm ? (
        <>
          <div>
            <p className="text-label font-medium uppercase tracking-wide text-muted">Amount due</p>
            <p className="mt-1 text-4xl font-bold tabular-nums text-primary">{formatCurrency(remainingDue)}</p>
            <p className="mt-1 text-label text-muted">Invoice #{gstInvoiceNumber}</p>
          </div>

          {!splitMode ? (
            <>
              <div>
                <p className="mb-2 text-label font-medium text-muted">Payment mode</p>
                <div className="grid grid-cols-4 gap-2">
                  {MODE_TILES.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedMode(id)}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center text-label transition-colors",
                        selectedMode === id
                          ? "border-accent bg-accent/10 text-primary ring-2 ring-accent"
                          : "border-border bg-card text-muted hover:bg-surface",
                      )}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.5} />
                      <span className="leading-tight">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="text-body font-medium text-accent underline-offset-2 hover:underline"
                onClick={() => {
                  setSplitMode(true);
                  setSelectedMode(null);
                  setSplitRows(() => {
                    const r = newSplitRow();
                    r.amount = Math.max(0, remainingDue).toFixed(2);
                    return [r];
                  });
                }}
              >
                Split payment
              </button>

              {selectedMode ? (
                <div className="space-y-3">
                  <Input
                    label="Amount received"
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                  />
                  {selectedMode === "cash" ? (
                    <p className="text-body text-primary">
                      Change to return:{" "}
                      <span className="font-semibold tabular-nums">{formatCurrency(cashChange)}</span>
                    </p>
                  ) : null}
                  {(selectedMode === "card" || selectedMode === "upi") && (
                    <Input
                      label="Reference / Last 4 digits (optional)"
                      value={referenceInput}
                      onChange={(e) => setReferenceInput(e.target.value)}
                    />
                  )}
                  {selectedMode === "custom" && (
                    <Input
                      label="Payment method name"
                      value={customNameInput}
                      onChange={(e) => setCustomNameInput(e.target.value)}
                    />
                  )}
                  <Button
                    type="button"
                    className="w-full"
                    loading={payMutation.isPending}
                    onClick={() => submitSingle()}
                  >
                    Confirm payment
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-body font-semibold text-primary">Split payment</p>
                <button
                  type="button"
                  className="text-label text-accent hover:underline"
                  onClick={() => {
                    setSplitMode(false);
                    setSplitErrors({});
                  }}
                >
                  Single payment
                </button>
              </div>
              <p className="text-label text-muted">
                Allocated:{" "}
                <span className="font-medium text-primary">
                  {formatCurrency(splitRows.reduce((s, r) => s + (parseFloat(r.amount.replace(/,/g, "")) || 0), 0))}
                </span>{" "}
                · Due: <span className="font-medium">{formatCurrency(remainingDue)}</span>
              </p>
              <ul className="space-y-3">
                {splitRows.map((row) => (
                  <li key={row.key} className="rounded-lg border border-border bg-surface/40 p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="min-w-[120px] flex-1">
                        <span className="mb-1 block text-label text-muted">Mode</span>
                        <select
                          className="h-9 w-full rounded-lg border border-border bg-card px-2 text-body text-primary"
                          value={row.mode}
                          onChange={(e) =>
                            setSplitRows((rows) =>
                              rows.map((x) => (x.key === row.key ? { ...x, mode: e.target.value as PaymentMode | "" } : x)),
                            )
                          }
                        >
                          {SPLIT_MODES.map((o) => (
                            <option key={o.label + o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="w-28">
                        <span className="mb-1 block text-label text-muted">Amount</span>
                        <input
                          className="h-9 w-full rounded-lg border border-border bg-card px-2 text-body text-primary"
                          inputMode="decimal"
                          value={row.amount}
                          onChange={(e) =>
                            setSplitRows((rows) =>
                              rows.map((x) => (x.key === row.key ? { ...x, amount: e.target.value } : x)),
                            )
                          }
                        />
                      </label>
                      {splitRows.length > 1 ? (
                        <button
                          type="button"
                          className="mb-0.5 rounded p-2 text-muted hover:bg-danger/10 hover:text-danger"
                          aria-label="Remove row"
                          onClick={() => setSplitRows((rows) => rows.filter((x) => x.key !== row.key))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                    {row.mode === "custom" ? (
                      <Input
                        className="mt-2"
                        label="Method name"
                        value={row.customName}
                        onChange={(e) =>
                          setSplitRows((rows) =>
                            rows.map((x) => (x.key === row.key ? { ...x, customName: e.target.value } : x)),
                          )
                        }
                      />
                    ) : null}
                    {(row.mode === "card" || row.mode === "upi") && (
                      <Input
                        className="mt-2"
                        label="Reference (optional)"
                        value={row.ref}
                        onChange={(e) =>
                          setSplitRows((rows) => rows.map((x) => (x.key === row.key ? { ...x, ref: e.target.value } : x)))
                        }
                      />
                    )}
                    {splitErrors[row.key] ? <p className="mt-1 text-label text-danger">{splitErrors[row.key]}</p> : null}
                  </li>
                ))}
              </ul>
              <Button type="button" variant="secondary" size="sm" className="gap-1" onClick={addSplitRow}>
                <Plus className="h-4 w-4" />
                Add row
              </Button>
              <Button
                type="button"
                className="w-full"
                loading={splitMutation.isPending}
                onClick={() => splitMutation.mutate()}
              >
                Confirm split payment
              </Button>
            </div>
          )}
        </>
      ) : null}

      {showCompletion ? (
        <div className="space-y-4">
          <Divider />
          <div className="flex items-center gap-2 text-success">
            <CheckCircle2 className="h-6 w-6 shrink-0" strokeWidth={1.75} />
            <span className="text-lg font-semibold">Payment complete</span>
          </div>
          <div>
            <p className="mb-2 text-label font-medium text-muted">Payments</p>
            <ul className="space-y-1">
              {nonTipPayments.map((p) => (
                <li key={p.id} className="flex justify-between text-body text-primary">
                  <span className="capitalize">{p.paymentMode.replace(/_/g, " ")}</span>
                  <span className="tabular-nums font-medium">{formatCurrency(paymentNetApplied(p))}</span>
                </li>
              ))}
            </ul>
          </div>

          {!tipSkipped ? (
            <div className="rounded-xl border border-border bg-surface/40 p-4">
              <p className="text-body font-medium text-primary">Add tip (optional)</p>
              <div className="mt-2 flex max-w-xs items-center gap-1 rounded-lg border border-border bg-card px-2">
                <span className="text-muted">₹</span>
                <input
                  className="w-full min-w-0 border-0 bg-transparent py-2 text-right text-body text-primary outline-none"
                  inputMode="decimal"
                  value={tipInput}
                  onChange={(e) => setTipInput(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {([10, 15, 20] as const).map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    className="rounded-full border border-border bg-card px-2 py-0.5 text-label hover:bg-surface"
                    onClick={() => {
                      const v = Math.round(billSubtotal * (pct / 100) * 100) / 100;
                      setTipInput(String(v));
                    }}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  loading={tipMutation.isPending}
                  onClick={() => {
                    const n = parseFloat(tipInput.replace(/,/g, ""));
                    if (!Number.isFinite(n) || n <= 0) {
                      emitToast("Enter a tip amount.", "info");
                      return;
                    }
                    tipMutation.mutate(n);
                  }}
                >
                  Add tip
                </Button>
                <button type="button" className="text-body text-muted hover:text-primary" onClick={() => setTipSkipped(true)}>
                  Skip
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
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
              className="w-full text-center text-label text-muted underline-offset-2 hover:text-accent hover:underline disabled:opacity-50"
              disabled={invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer}
              onClick={() =>
                void invoicePdf.downloadServerPdf().catch((e) => emitToast(getApiErrorMessage(e)))
              }
            >
              {invoicePdf.isDownloadingServer ? "Downloading…" : "Get PDF from server"}
            </button>
            <Button type="button" className="w-full" onClick={() => navigate("/app/orders")}>
              New order
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
