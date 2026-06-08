import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { ArrowLeft, Trash2 } from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Divider } from "../../components/ui/Divider";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";
import { Toggle } from "../../components/ui/Toggle";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import { usePreferences } from "../../hooks/usePreferences";
import { PaymentPanel } from "../../components/orders/PaymentPanel";
import { loyaltyTierBadgeStyle, loyaltyTierClass } from "../../constants/loyalty";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import type { FinaliseBillResponse, OrderBillPreviewResponse } from "../../types/billing";
import type { OrderDetailResponse, OrderItemLine, OrderWriteResponse, PromoAppliedSummary } from "../../types/orders";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useInvoicePdfActions } from "../../hooks/useInvoicePdfActions";
import type { CustomerSearchRow } from "../../types/customers";
import type { OrderPaymentsResponse } from "../../types/payments";

const STAFF_PROMO_PICK_EDITABLE_STATUSES = new Set([
  "created",
  "sent_to_kitchen",
  "preparing",
  "ready",
  "served",
]);

type StaffPickablePromoRow = {
  id: string;
  name: string;
  discountType: "percentage" | "flat";
  discountValue: number;
  appliesTo: string;
  applyMode?: "per_line" | "order_once";
};

function promoAppliesToLabelBill(appliesTo: string) {
  if (appliesTo === "all_items") return "Applies to all menu items.";
  if (appliesTo === "category") return "Applies to selected categories.";
  return "Applies to specific menu items.";
}

function promoApplyModeExplainBill(mode: StaffPickablePromoRow["applyMode"]) {
  return mode === "per_line"
    ? "Computes a discount on each matching line (several discount rows on the bill)."
    : "One discount on the combined eligible subtotal (single row on the bill).";
}

function billItemMergeKey(it: OrderItemLine): string {
  const aids = [...it.addons.map((a) => a.addonOptionId)].sort().join("\0");
  const notes = (it.notes ?? "").trim();
  return `${it.menuItemId}|${it.variantId ?? ""}|${aids}|${notes}`;
}

function addonSummary(addons: Array<{ name: string }>): string | null {
  if (addons.length === 0) return null;
  return addons.map((a) => a.name).join(", ");
}

function discountDescription(d: OrderDetailResponse["discounts"][0]): string {
  if (d.reason?.trim()) return d.reason.trim();
  return d.label;
}

/** Promo-backed discount lines (label usually starts with “Promo:”). */
function isPromoDiscount(d: OrderDetailResponse["discounts"][0]): boolean {
  if (d.promoRuleId) return true;
  const hint = `${d.label} ${d.reason ?? ""}`.toLowerCase();
  return hint.includes("promo rule") || hint.includes("auto promo");
}

function isManagerRole(role: string) {
  return role === "manager" || role === "owner";
}

function useNarrowBilling() {
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const fn = () => setNarrow(mq.matches);
    mq.addEventListener("change", fn);
    fn();
    return () => mq.removeEventListener("change", fn);
  }, []);
  return narrow;
}

function BillSkeleton() {
  return (
    <div className="animate-pulse space-y-4 p-4">
      <div className="h-6 w-40 rounded bg-surface" />
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex justify-between gap-4 border-b border-border pb-3">
            <div className="flex-1 space-y-2">
              <div className="h-4 max-w-xs rounded bg-surface w-[60%]" />
              <div className="h-3 max-w-[200px] rounded bg-surface w-[45%]" />
            </div>
            <div className="h-4 w-16 rounded bg-surface" />
          </div>
        ))}
      </div>
      <div className="h-px w-full bg-border" />
      <div className="h-4 w-full rounded bg-surface" />
      <div className="h-4 w-2/3 rounded bg-surface" />
    </div>
  );
}

export function BillPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const outletId = useEffectiveOutletId() ?? null;
  const narrow = useNarrowBilling();
  const canApplyDiscount = usePermission("can_apply_discount");
  const canTakeOrders = usePermission("canTakeOrders");
  const canRemovePromoOnBill = canApplyDiscount || canTakeOrders;

  const [tipInput, setTipInput] = useState("");
  const [tipTouched, setTipTouched] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountType, setDiscountType] = useState<"percentage" | "flat">("percentage");
  const [discountScope, setDiscountScope] = useState<"order_level" | "item_level">("order_level");
  const [discountValue, setDiscountValue] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [discountItemId, setDiscountItemId] = useState<string>("");
  const [managerPin, setManagerPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [optimisticCharges, setOptimisticCharges] = useState<Record<string, boolean>>({});
  const [linkOpen, setLinkOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [redeemPoints, setRedeemPoints] = useState("");
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const debouncedCustomerSearch = useDebouncedValue(customerSearch, 300);

  const discountFormRef = useRef<HTMLDivElement>(null);

  const orderIdIsValidUuid = useMemo(
    () => (orderId ? z.string().uuid().safeParse(orderId).success : false),
    [orderId],
  );

  const detailQuery = useQuery({
    queryKey: orderId ? queryKeys.orders.detail(orderId) : ["orders", "detail", "none"],
    queryFn: async () => {
      const res = await api.get<OrderDetailResponse>(`/orders/${orderId}`);
      return res.data;
    },
    enabled: Boolean(orderId && orderIdIsValidUuid),
  });

  const order = detailQuery.data;
  const isFinalised = Boolean(order?.gstInvoiceNumber ?? null);

  const invoicePdf = useInvoicePdfActions(orderId, { prefetch: isFinalised });

  const canEditStaffPromosOnBill = useMemo(() => {
    if (!order) return false;
    if (isFinalised) return false;
    return STAFF_PROMO_PICK_EDITABLE_STATUSES.has(order.status);
  }, [order, isFinalised]);

  const staffPickableQuery = useQuery({
    queryKey: outletId ? queryKeys.orders.staffPickablePromos(outletId) : ["orders", "staffPickablePromos", "none"],
    queryFn: async () => {
      const res = await api.get<StaffPickablePromoRow[]>("/orders/staff-pickable-promos");
      return res.data;
    },
    enabled: Boolean(
      orderIdIsValidUuid && outletId && canTakeOrders && canEditStaffPromosOnBill && order && order.status !== "cancelled",
    ),
  });

  const staffPromoPatchMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      if (!orderId) throw new Error("Missing order");
      const res = await api.patch<OrderWriteResponse>(`/orders/${orderId}/staff-promo-picks`, {
        staffSelectedPromoRuleIds: ids,
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (orderId) {
        queryClient.setQueryData(queryKeys.orders.detail(orderId), data);
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
      }
      if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
      const rows = data.promoApplied;
      if (rows?.length) {
        const lines = rows.map((p: PromoAppliedSummary) => `${p.name} (${formatCurrency(p.amount)})`);
        emitToast(`Promo updated: ${lines.join(" · ")}`, "info");
      }
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const billQuery = useQuery({
    queryKey: orderId ? queryKeys.orders.bill(orderId) : ["orders", "bill", "none"],
    queryFn: async () => {
      const res = await api.get<OrderBillPreviewResponse>(`/orders/${orderId}/bill`);
      return res.data;
    },
    enabled: Boolean(orderIdIsValidUuid && orderId && order && order.status !== "cancelled"),
  });

  const customerSearchQuery = useQuery({
    queryKey: queryKeys.customerSearch(useAuthStore.getState().user?.merchant_id ?? "none", debouncedCustomerSearch),
    queryFn: async () =>
      (await api.get<CustomerSearchRow[]>("/customers/search", { params: { q: debouncedCustomerSearch } })).data,
    enabled: Boolean(linkOpen && debouncedCustomerSearch.trim().length >= 2),
  });
  const linkedCustomerDetailQuery = useQuery({
    queryKey: order?.customer?.id ? queryKeys.customerDetail(order.customer.id) : ["customerDetail", "none"],
    queryFn: async () => (await api.get<{ loyaltyTier?: string; loyaltyPoints?: number }>(`/customers/${order?.customer?.id}`)).data,
    enabled: Boolean(order?.customer?.id),
  });
  const paymentsQuery = useQuery({
    queryKey: orderId ? queryKeys.orders.payments(orderId) : ["orders", "payments", "none"],
    queryFn: async () => (await api.get<OrderPaymentsResponse>(`/payments/${orderId}`)).data,
    enabled: Boolean(orderId),
  });

  const linkCustomerMutation = useMutation({
    mutationFn: async (customerId: string) => {
      if (!orderId) throw new Error("Missing order");
      return (await api.post<OrderWriteResponse>(`/orders/${orderId}/link-customer`, { customerId })).data;
    },
    onSuccess: (data) => {
      if (!orderId) return;
      queryClient.setQueryData(queryKeys.orders.detail(orderId), data);
      setLinkOpen(false);
      setCustomerSearch("");
      emitToast("Customer linked.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });
  const unlinkCustomerMutation = useMutation({
    mutationFn: async () => {
      if (!orderId) throw new Error("Missing order");
      return (await api.post<OrderWriteResponse>(`/orders/${orderId}/unlink-customer`)).data;
    },
    onSuccess: (data) => {
      if (!orderId) return;
      queryClient.setQueryData(queryKeys.orders.detail(orderId), data);
      setLinkOpen(false);
      setCustomerSearch("");
      setRedeemPoints("");
      setRedeemError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
      emitToast("Customer unlinked.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const redeemMutation = useMutation({
    mutationFn: async (pointsToRedeem: number) => {
      if (!orderId || !order?.customer?.id) throw new Error("Customer not linked");
      return (
        await api.post(`/customers/${order.customer.id}/loyalty/redeem`, {
          orderId,
          pointsToRedeem,
        })
      ).data as { payment?: unknown; loyaltyPoints: number };
    },
    onSuccess: () => {
      if (!orderId) return;
      setRedeemPoints("");
      setRedeemError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
      if (order?.customer?.id) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.customerDetail(order.customer.id) });
      }
      void detailQuery.refetch();
      emitToast("Loyalty redemption applied.", "info");
    },
    onError: (e) => setRedeemError(getApiErrorMessage(e)),
  });
  const undoRedeemMutation = useMutation({
    mutationFn: async (paymentId: string) => {
      if (!authUser?.staff_id) throw new Error("Current user staff ID missing.");
      const payment = (paymentsQuery.data?.payments ?? []).find((p) => p.id === paymentId);
      if (!payment) throw new Error("Redemption payment not found.");
      return (
        await api.post(`/payments/${paymentId}/refund`, {
          refundAmount: payment.amount,
          refundMode: "store_credit",
          reason: "Customer chose not to use loyalty redemption",
          authorizedBy: authUser.staff_id,
        })
      ).data;
    },
    onSuccess: () => {
      if (!orderId) return;
      setRedeemError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
      void detailQuery.refetch();
      if (order?.customer?.id) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.customerDetail(order.customer.id) });
      }
      emitToast("Redeemed points removed.", "info");
    },
    onError: (e) => setRedeemError(getApiErrorMessage(e)),
  });

  const bill = billQuery.data?.bill;
  const discountPolicy = billQuery.data?.discountPolicy;

  useEffect(() => {
    if (!tipTouched && bill && !isFinalised) {
      setTipInput(bill.tipAmount > 0 ? String(bill.tipAmount) : "");
    }
  }, [bill, tipTouched, isFinalised]);

  useEffect(() => {
    if (isFinalised && order) {
      setTipInput((order.tipAmount ?? 0) > 0 ? String(order.tipAmount ?? 0) : "");
    }
  }, [isFinalised, order]);

  const tipNum = useMemo(() => {
    const n = parseFloat(tipInput.replace(/,/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [tipInput]);

  const baseTotalNoTip = useMemo(() => {
    if (!bill) return 0;
    return bill.totalAmount - bill.tipAmount;
  }, [bill]);

  const displayGrandTotal = useMemo(() => {
    if (isFinalised && order) return order.grandTotal;
    return baseTotalNoTip + tipNum;
  }, [isFinalised, order, baseTotalNoTip, tipNum]);
  const preferences = usePreferences();
  const loyaltyRedeemRate = Number(preferences.loyaltyRedeemRate ?? 0);
  const loyaltyMinRedeem = Number(preferences.loyaltyMinRedeem ?? 0);
  const loyaltyEnabled = Boolean(preferences.loyaltyEnabled ?? false);
  const linkedCustomerTier =
    (linkedCustomerDetailQuery.data?.loyaltyTier ?? order?.customer?.loyaltyTier ?? null) as string | null;
  const linkedCustomerPoints = Number(
    linkedCustomerDetailQuery.data?.loyaltyPoints ??
      (order?.customer as unknown as { loyaltyPoints?: number } | null)?.loyaltyPoints ??
      0,
  );
  const redeemPointsNum = Math.floor(Number(redeemPoints || 0));
  const redeemValue = Math.max(0, redeemPointsNum * loyaltyRedeemRate);
  const appliedRedeemPayment = (paymentsQuery.data?.payments ?? []).find(
    (p) => p.paymentMode === "wallet" && !p.isTip && (p.refunds?.length ?? 0) === 0,
  );
  const canAuthorizeUndo = isManagerRole(String(authUser?.role ?? ""));
  const showLoyaltyBlock =
    loyaltyEnabled && Boolean(order?.customer) && order?.status !== "completed" && order?.status !== "cancelled";
  const canApplyRedeem = Boolean(order?.status === "billed");

  const gstModeLabel = useMemo(() => {
    if (!bill?.lines?.length) return { variant: "neutral" as const, text: "No GST on items" };
    const igst = bill.lines.some((l) => l.taxMode === "igst");
    if (igst) return { variant: "warning" as const, text: "Inter-state — IGST applicable" };
    const gst = bill.lines.some((l) => l.taxMode === "cgst_sgst");
    if (gst) return { variant: "neutral" as const, text: "Intra-state — CGST+SGST" };
    return { variant: "neutral" as const, text: "No GST on items" };
  }, [bill]);

  const lineById = useMemo(() => {
    const m = new Map<string, NonNullable<typeof bill>["lines"][0]>();
    if (bill) for (const l of bill.lines) m.set(l.orderItemId, l);
    return m;
  }, [bill]);

  const mergedBillRows = useMemo(() => {
    if (!order) return [];
    type Row = {
      mergeKey: string;
      menuItemName: string;
      variantName: string | null;
      addons: OrderItemLine["addons"];
      quantity: number;
      unitPrice: number;
      lineTotalWithTax: number;
    };
    const acc = new Map<string, Row>();
    for (const it of order.items) {
      const k = billItemMergeKey(it);
      const bl = lineById.get(it.id);
      const lt = bl?.lineTotalWithTax ?? it.lineTotal;
      const cur = acc.get(k);
      if (cur) {
        cur.quantity += it.quantity;
        cur.lineTotalWithTax += lt;
      } else {
        acc.set(k, {
          mergeKey: k,
          menuItemName: it.menuItemName,
          variantName: it.variantName,
          addons: it.addons,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          lineTotalWithTax: lt,
        });
      }
    }
    return [...acc.values()].sort((a, b) => a.menuItemName.localeCompare(b.menuItemName));
  }, [order, lineById]);

  const chargeMutation = useMutation({
    mutationFn: async (p: { chargeId: string; isApplied: boolean }) => {
      await api.post(`/orders/${orderId}/charges`, p);
    },
    onMutate: async ({ chargeId, isApplied }) => {
      setOptimisticCharges((s) => ({ ...s, [chargeId]: isApplied }));
    },
    onError: (e, { chargeId }) => {
      setOptimisticCharges((s) => {
        const n = { ...s };
        delete n[chargeId];
        return n;
      });
      emitToast(getApiErrorMessage(e));
    },
    onSettled: () => {
      setOptimisticCharges({});
      if (orderId) void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
    },
  });

  const removeDiscountMutation = useMutation({
    mutationFn: async (discountId: string) => {
      await api.delete(`/orders/${orderId}/discounts/${discountId}`);
    },
    onSuccess: () => {
      if (orderId) void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId!) });
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const addDiscountMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      await api.post(`/orders/${orderId}/discount`, body);
    },
    onSuccess: () => {
      if (orderId) void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId!) });
      setDiscountOpen(false);
      setDiscountValue("");
      setDiscountReason("");
      setDiscountItemId("");
      setManagerPin("");
      setPinError(null);
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const finaliseMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<FinaliseBillResponse>(`/orders/${orderId}/bill/finalise`, {
        tipAmount: tipNum,
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (orderId) {
        queryClient.setQueryData(queryKeys.orders.detail(orderId), data.order);
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
        if (outletId) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
        }
      }
      emitToast(`Billed — ${data.gstInvoiceNumber}`, "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const dismissDiscountForm = useCallback(() => {
    setDiscountOpen(false);
    setDiscountValue("");
    setDiscountReason("");
    setDiscountItemId("");
    setManagerPin("");
    setPinError(null);
  }, []);

  useEffect(() => {
    if (!discountOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismissDiscountForm();
    };
    const onDown = (e: MouseEvent) => {
      if (discountFormRef.current && !discountFormRef.current.contains(e.target as Node)) {
        dismissDiscountForm();
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [discountOpen, dismissDiscountForm]);

  const submitDiscount = async () => {
    if (!orderId) return;
    const val = parseFloat(discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      emitToast("Enter a valid discount value.", "info");
      return;
    }
    if (discountScope === "item_level" && !discountItemId) {
      emitToast("Select an item for this discount.", "info");
      return;
    }

    const needsPin =
      discountPolicy?.discountRequiresManager === true &&
      discountType === "percentage" &&
      val > (discountPolicy.discountManagerThresholdPercent ?? 10);

    let authorizedBy: string | null = null;
    if (needsPin) {
      if (managerPin.length !== 4) {
        emitToast("Enter the manager PIN (4 digits).", "info");
        return;
      }
      if (!outletId) return;
      setPinError(null);
      try {
        const res = await api.post<{ user: Record<string, unknown> }>("/auth/pin-login", {
          outlet_id: outletId,
          pin: managerPin,
        });
        const role = String(res.data.user?.role ?? "");
        if (!isManagerRole(role)) {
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
    }

    addDiscountMutation.mutate({
      discountType,
      discountValue: val,
      scope: discountScope,
      orderItemId: discountScope === "item_level" ? discountItemId : null,
      reason: discountReason.trim() || null,
      authorizedBy,
    });
  };

  const slabRows = useMemo(() => {
    if (!bill) return [];
    return bill.gstSlabSummary.filter(
      (r) =>
        Math.abs(r.cgst) > 0.001 ||
        Math.abs(r.sgst) > 0.001 ||
        Math.abs(r.igst) > 0.001 ||
        Math.abs(r.cess) > 0.001,
    );
  }, [bill]);

  if (!orderId) {
    return (
      <div className="p-4">
        <p className="text-body text-muted">Missing order.</p>
        <Button type="button" variant="secondary" className="mt-4" onClick={() => navigate("/app/orders/active")}>
          Back to orders
        </Button>
      </div>
    );
  }

  if (!orderIdIsValidUuid) {
    return (
      <div className="p-4">
        <p className="text-body text-danger">Invalid order link.</p>
        <p className="mt-2 text-body text-muted">
          The URL must include a valid order ID. Paths such as{" "}
          <code className="rounded bg-surface px-1 py-0.5 text-label">/orders/new/bill</code> are not valid — create
          the order and open Bill from the order screen.
        </p>
        <Button type="button" variant="secondary" className="mt-4" onClick={() => navigate("/app/orders/active")}>
          Back to orders
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1 px-2"
          onClick={() => navigate(`/app/orders/${orderId}`)}
        >
          <ArrowLeft className="h-4 w-4" />
          Order
        </Button>
        <h1 className="text-lg font-semibold text-primary">Bill</h1>
      </header>

      {detailQuery.isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      ) : detailQuery.isError || !order ? (
        <div className="p-4">
          <p className="text-body text-danger">Could not load order.</p>
          <Button type="button" variant="secondary" className="mt-4" onClick={() => navigate("/app/orders/active")}>
            Back to orders
          </Button>
        </div>
      ) : order.status === "cancelled" ? (
        <div className="p-4">
          <p className="text-body text-muted">This order was cancelled.</p>
          <Button type="button" variant="secondary" className="mt-4" onClick={() => navigate("/app/orders/active")}>
            Back to orders
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            "flex min-h-0 flex-1 gap-4 overflow-hidden p-4",
            narrow ? "flex-col" : "flex-row",
          )}
        >
          {/* Left — itemised */}
          <section
            className={cn(
              "flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card",
              narrow ? "max-h-[50vh] w-full" : "w-full max-w-none lg:w-[55%]",
            )}
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
              <Badge variant={gstModeLabel.variant === "warning" ? "warning" : "neutral"}>
                {gstModeLabel.text}
              </Badge>
              {!order.customer ? <Button type="button" variant="ghost" size="sm" className="text-muted" onClick={() => setLinkOpen((v) => !v)}>Link customer</Button> : null}
              {order.customer ? (
                <div className="ml-auto flex items-center gap-2">
                  <span className="text-label text-muted">{order.customer.fullName}</span>
                  {linkedCustomerTier ? (
                    loyaltyEnabled ? (
                      <span className={`rounded px-2 py-0.5 text-label ${loyaltyTierClass(linkedCustomerTier)}`}>{linkedCustomerTier}</span>
                    ) : null
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted"
                    loading={unlinkCustomerMutation.isPending}
                    onClick={() => unlinkCustomerMutation.mutate()}
                  >
                    Remove customer
                  </Button>
                </div>
              ) : null}
            </div>
            {linkOpen && !order.customer ? (
              <div className="border-b border-border px-4 py-3">
                <Input
                  placeholder="Search customer by mobile or name"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                />
                <div className="mt-2 space-y-1">
                  {(customerSearchQuery.data ?? []).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="flex w-full items-center justify-between rounded border border-border px-2 py-1 text-left hover:bg-surface"
                      onClick={() => linkCustomerMutation.mutate(c.id)}
                    >
                      <span className="text-body text-primary">{c.name} · {c.mobile}</span>
                      {loyaltyEnabled ? (
                      <span
                        className={`rounded px-2 py-0.5 text-label ${loyaltyTierClass(c.loyaltyTier)}`}
                        style={loyaltyTierBadgeStyle(c.loyaltyTierColor)}
                      >
                        {c.loyaltyTier} · {c.loyaltyPoints} pts
                      </span>
                      ) : null}
                    </button>
                  ))}
                  {customerSearchQuery.isFetching ? <p className="text-label text-muted">Searching…</p> : null}
                </div>
              </div>
            ) : null}
            {showLoyaltyBlock ? (
              <div className="border-b border-border px-4 py-3">
                <h4 className="text-label font-semibold text-primary">Redeem Loyalty Points</h4>
                <p className="mt-1 text-label text-muted">
                  Balance: {linkedCustomerPoints} points · Value: {formatCurrency(linkedCustomerPoints * loyaltyRedeemRate)}
                </p>
                <p className="text-label text-muted">Minimum redeem: {loyaltyMinRedeem} points</p>
                {!canApplyRedeem ? (
                  <p className="mt-1 text-label text-muted">Finalise the bill first to redeem points.</p>
                ) : null}
                <div className="mt-2 flex items-center gap-2">
                  <Input
                    className="w-40"
                    placeholder="Points to redeem"
                    value={redeemPoints}
                    disabled={!canApplyRedeem}
                    onChange={(e) => {
                      setRedeemPoints(e.target.value.replace(/\D/g, ""));
                      setRedeemError(null);
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!canApplyRedeem}
                    loading={redeemMutation.isPending}
                    onClick={() => {
                      if (!canApplyRedeem) return;
                      if (redeemPointsNum < loyaltyMinRedeem) {
                        setRedeemError(`Enter at least ${loyaltyMinRedeem} points.`);
                        return;
                      }
                      if (redeemPointsNum > linkedCustomerPoints) {
                        setRedeemError("Cannot exceed customer balance.");
                        return;
                      }
                      if (redeemValue > displayGrandTotal) {
                        setRedeemError("Redemption value exceeds remaining total.");
                        return;
                      }
                      redeemMutation.mutate(redeemPointsNum);
                    }}
                  >
                    Apply
                  </Button>
                  {appliedRedeemPayment ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={!canAuthorizeUndo}
                      loading={undoRedeemMutation.isPending}
                      onClick={() => undoRedeemMutation.mutate(appliedRedeemPayment.id)}
                      title={!canAuthorizeUndo ? "Manager/Owner required to remove applied redemption." : undefined}
                    >
                      Remove applied redemption
                    </Button>
                  ) : null}
                </div>
                <p className="mt-1 text-label text-muted">= {formatCurrency(redeemValue)} off your bill</p>
                {appliedRedeemPayment ? (
                  <p className="mt-1 text-label text-muted">
                    Applied: {formatCurrency(appliedRedeemPayment.amount)} via wallet payment.
                  </p>
                ) : null}
                {!canAuthorizeUndo && appliedRedeemPayment ? (
                  <p className="mt-1 text-label text-muted">Ask manager/owner to remove applied redemption.</p>
                ) : null}
                {redeemError ? <p className="mt-1 text-label text-danger">{redeemError}</p> : null}
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {staffPickableQuery.data &&
              staffPickableQuery.data.length > 0 &&
              canEditStaffPromosOnBill &&
              canTakeOrders ? (
                <div className="border-b border-border p-4">
                  <h3 className="mb-2 text-label font-semibold text-primary">Promotions</h3>
                  <p className="mb-3 text-[12px] leading-snug text-muted">
                    Same rules as Promo rules in settings — nothing applies until you add it here. Adjust if the bill
                    preview fails or discounts look wrong.
                  </p>
                  <ul className="space-y-3">
                    {staffPickableQuery.data.map((p) => {
                      const picks = order.staffPromoPickIds ?? [];
                      const onOrder = picks.includes(p.id);
                      const offLabel =
                        p.discountType === "percentage"
                          ? `${p.discountValue}% off`
                          : `${formatCurrency(p.discountValue)} off`;
                      const mode = p.applyMode === "per_line" ? "per_line" : "order_once";
                      return (
                        <li key={p.id} className="rounded-lg border border-border bg-surface/50 px-3 py-2.5">
                          <p className="text-body font-semibold text-primary">{p.name}</p>
                          <p className="mt-0.5 text-body text-muted">{offLabel}</p>
                          <p className="mt-1 text-[11px] leading-snug text-muted">{promoAppliesToLabelBill(p.appliesTo)}</p>
                          <p className="mt-1 text-[11px] leading-snug text-muted">{promoApplyModeExplainBill(mode)}</p>
                          <div className="mt-2">
                            {onOrder ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={staffPromoPatchMutation.isPending}
                                onClick={() => {
                                  const next = picks.filter((id) => id !== p.id);
                                  staffPromoPatchMutation.mutate(next);
                                }}
                              >
                                Remove from order
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                disabled={staffPromoPatchMutation.isPending}
                                onClick={() => {
                                  const next = [...new Set([...picks, p.id])];
                                  staffPromoPatchMutation.mutate(next);
                                }}
                              >
                                Add to order
                              </Button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {billQuery.isLoading ? (
                <BillSkeleton />
              ) : billQuery.isError ? (
                <p className="p-4 text-body text-danger">Could not load bill preview.</p>
              ) : (
                <>
                  <div className="p-4">
                    <ul className="space-y-4">
                      {mergedBillRows.map((it) => {
                        const sum = addonSummary(it.addons);
                        return (
                          <li
                            key={it.mergeKey}
                            className="flex gap-4 border-b border-border/80 pb-4 last:border-0 last:pb-0"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-primary">{it.menuItemName}</p>
                              {it.variantName ? (
                                <p className="text-label text-muted">{it.variantName}</p>
                              ) : null}
                              {sum ? <p className="text-label text-muted">{sum}</p> : null}
                            </div>
                            <div className="shrink-0 text-right text-body">
                              <p className="text-muted">×{it.quantity}</p>
                              <p className="text-muted">{formatCurrency(it.unitPrice)}</p>
                              <p className="mt-1 font-semibold text-primary">
                                {formatCurrency(it.lineTotalWithTax)}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <Divider />

                  <div className="p-4">
                    <h3 className="mb-3 text-label font-semibold text-primary">Discounts</h3>
                    <ul className="space-y-2">
                      {order.discounts.map((d) => {
                        const promo = isPromoDiscount(d);
                        return (
                          <li
                            key={d.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-body text-primary">− {discountDescription(d)}</p>
                                {promo ? (
                                  <Badge variant="neutral" className="text-[10px] uppercase">
                                    {d.promoRuleId ? "Promo" : "Auto"}
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="text-label text-muted">−{formatCurrency(d.amount)}</p>
                            </div>
                            {!isFinalised && ((!promo && canApplyDiscount) || (promo && canRemovePromoOnBill)) ? (
                              <button
                                type="button"
                                className="rounded p-1 text-muted hover:bg-surface hover:text-danger"
                                aria-label={promo ? "Remove promo" : "Remove discount"}
                                disabled={removeDiscountMutation.isPending}
                                onClick={() => removeDiscountMutation.mutate(d.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                    {canApplyDiscount && !isFinalised ? (
                      <div className="mt-3">
                        {!discountOpen ? (
                          <Button type="button" variant="secondary" size="sm" onClick={() => setDiscountOpen(true)}>
                            Add discount
                          </Button>
                        ) : (
                          <div
                            ref={discountFormRef}
                            className="mt-2 space-y-3 rounded-lg border border-border bg-surface/50 p-3"
                          >
                            <div className="flex flex-wrap gap-2">
                              <span className="w-full text-label text-muted">Discount type</span>
                              {(["percentage", "flat"] as const).map((t) => (
                                <Button
                                  key={t}
                                  type="button"
                                  size="sm"
                                  variant={discountType === t ? "primary" : "secondary"}
                                  onClick={() => setDiscountType(t)}
                                >
                                  {t === "percentage" ? "Percentage" : "Flat amount"}
                                </Button>
                              ))}
                            </div>
                            <Input
                              label={discountType === "percentage" ? "Value (%)" : "Amount"}
                              inputMode="decimal"
                              value={discountValue}
                              onChange={(e) => setDiscountValue(e.target.value)}
                              placeholder={discountType === "percentage" ? "e.g. 10" : "e.g. 50"}
                            />
                            <div className="flex flex-wrap gap-2">
                              <span className="w-full text-label text-muted">Apply to</span>
                              <Button
                                type="button"
                                size="sm"
                                variant={discountScope === "order_level" ? "primary" : "secondary"}
                                onClick={() => setDiscountScope("order_level")}
                              >
                                Entire order
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={discountScope === "item_level" ? "primary" : "secondary"}
                                onClick={() => setDiscountScope("item_level")}
                              >
                                Specific item
                              </Button>
                            </div>
                            {discountScope === "item_level" ? (
                              <label className="block">
                                <span className="mb-1 block text-label text-muted">Item</span>
                                <select
                                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary"
                                  value={discountItemId}
                                  onChange={(e) => setDiscountItemId(e.target.value)}
                                >
                                  <option value="">Select…</option>
                                  {order.items.map((it) => (
                                    <option key={it.id} value={it.id}>
                                      {it.menuItemName}
                                      {it.variantName ? ` — ${it.variantName}` : ""}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ) : null}
                            <Input
                              label="Reason (optional)"
                              value={discountReason}
                              onChange={(e) => setDiscountReason(e.target.value)}
                            />
                            {discountPolicy?.discountRequiresManager &&
                            discountType === "percentage" &&
                            parseFloat(discountValue) > (discountPolicy.discountManagerThresholdPercent ?? 10) ? (
                              <div className="rounded-lg border border-border bg-card p-3">
                                <p className="text-body text-primary">Manager authorisation</p>
                                <Input
                                  className="mt-2"
                                  label="Manager PIN"
                                  type="password"
                                  inputMode="numeric"
                                  autoComplete="one-time-code"
                                  maxLength={4}
                                  value={managerPin}
                                  onChange={(e) => setManagerPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                                />
                                {pinError ? <p className="mt-2 text-body text-danger">{pinError}</p> : null}
                              </div>
                            ) : null}
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => dismissDiscountForm()}
                              >
                                Cancel
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                loading={addDiscountMutation.isPending}
                                onClick={() => void submitDiscount()}
                              >
                                Apply
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {bill && bill.additionalChargeOptions.length > 0 ? (
                    <>
                      <Divider />
                      <div className="p-4">
                        <h3 className="mb-3 text-label font-semibold text-primary">Additional charges</h3>
                        <ul className="space-y-3">
                          {bill.additionalChargeOptions.map((ch) => {
                            const applied = optimisticCharges[ch.chargeId] ?? ch.isApplied;
                            return (
                              <li
                                key={ch.chargeId}
                                className={cn(
                                  "flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2",
                                  !applied && "opacity-70",
                                )}
                              >
                                <div className="min-w-0">
                                  <p
                                    className={cn(
                                      "font-medium text-primary",
                                      !applied && "text-muted line-through decoration-muted",
                                    )}
                                  >
                                    {ch.name}
                                  </p>
                                  <p className="text-label text-muted">
                                    {formatCurrency(ch.amountIfApplied)}
                                    {ch.isTaxable ? ` + tax ${formatCurrency(ch.taxIfApplied)}` : ""}
                                  </p>
                                </div>
                                <Toggle
                                  checked={applied}
                                  disabled={isFinalised || chargeMutation.isPending}
                                  loading={chargeMutation.isPending}
                                  aria-label={`Toggle ${ch.name}`}
                                  onChange={(next) => {
                                    if (isFinalised) return;
                                    chargeMutation.mutate({ chargeId: ch.chargeId, isApplied: next });
                                  }}
                                />
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </>
                  ) : null}
                </>
              )}
            </div>
          </section>

          {/* Right — summary */}
          <section className={cn("flex min-h-0 flex-col", narrow ? "w-full" : "w-full lg:w-[45%] lg:max-w-md")}>
            <Card
              className={cn(
                "flex min-h-0 flex-1 flex-col overflow-hidden p-4",
                isFinalised && "min-h-[320px]",
                chargeMutation.isPending && "opacity-70",
              )}
            >
              {isFinalised && order.gstInvoiceNumber ? (
                <div className="mb-4 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2">
                  <p className="text-label text-muted">Invoice</p>
                  <p className="text-lg font-bold text-primary">#{order.gstInvoiceNumber}</p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="mt-2 w-full"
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
                    className="mt-1.5 w-full text-center text-label text-muted underline-offset-2 hover:text-accent hover:underline disabled:opacity-50"
                    disabled={invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer}
                    onClick={() =>
                      void invoicePdf.downloadServerPdf().catch((e) => emitToast(getApiErrorMessage(e)))
                    }
                  >
                    {invoicePdf.isDownloadingServer ? "Downloading…" : "Get PDF from server"}
                  </button>
                  <button
                    type="button"
                    className="mt-1.5 w-full text-center text-[11px] text-muted hover:text-primary disabled:opacity-50"
                    disabled={invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer}
                    onClick={() =>
                      void invoicePdf.openClientPdf().catch((e) => emitToast(getApiErrorMessage(e)))
                    }
                  >
                    Open print view
                  </button>
                </div>
              ) : null}

              {billQuery.isLoading || !bill ? (
                <div className="flex flex-1 items-center justify-center py-12">
                  <Spinner />
                </div>
              ) : (
                <>
                  <div className="space-y-2 text-body">
                    <div className="flex justify-between gap-2">
                      <span className="text-muted">Subtotal</span>
                      <span className="font-medium text-primary">{formatCurrency(bill.subtotal)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted">Discount</span>
                      <span className={bill.discountAmount > 0 ? "font-medium text-danger" : "text-primary"}>
                        {bill.discountAmount > 0 ? "−" : ""}
                        {formatCurrency(bill.discountAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted">Taxable amount</span>
                      <span className="font-medium text-primary">{formatCurrency(bill.taxableAmount)}</span>
                    </div>
                    {slabRows.length > 0 ? (
                      <div className="space-y-1 pt-1">
                        {slabRows.map((row) => (
                          <div key={row.slabLabel} className="flex justify-between gap-2 text-label text-muted">
                            <span>{row.slabLabel}</span>
                            <span>
                              {row.igst > 0.001
                                ? `IGST ${formatCurrency(row.igst)}`
                                : `CGST ${formatCurrency(row.cgst)} · SGST ${formatCurrency(row.sgst)}`}
                              {row.cess > 0.001 ? ` · Cess ${formatCurrency(row.cess)}` : ""}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex justify-between gap-2">
                      <span className="text-muted">Tax total</span>
                      <span className="font-medium text-primary">{formatCurrency(bill.taxAmount)}</span>
                    </div>
                    {(bill.additionalCharges > 0 || bill.additionalChargesTax > 0) && (
                      <>
                        <div className="flex justify-between gap-2">
                          <span className="text-muted">Additional charges</span>
                          <span className="font-medium text-primary">{formatCurrency(bill.additionalCharges)}</span>
                        </div>
                        {bill.additionalChargesTax > 0 ? (
                          <div className="flex justify-between gap-2 text-label text-muted">
                            <span>Tax on charges</span>
                            <span>{formatCurrency(bill.additionalChargesTax)}</span>
                          </div>
                        ) : null}
                      </>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-muted">Tip</span>
                      {!isFinalised ? (
                        <div className="flex max-w-[140px] items-center gap-1 rounded-lg border border-border bg-card px-2">
                          <span className="text-muted">₹</span>
                          <input
                            className="w-full min-w-0 border-0 bg-transparent py-1.5 text-right text-body text-primary outline-none"
                            inputMode="decimal"
                            value={tipInput}
                            onChange={(e) => {
                              setTipTouched(true);
                              setTipInput(e.target.value);
                            }}
                            placeholder="0"
                          />
                        </div>
                      ) : (
                        <span className="font-medium text-primary">{formatCurrency(order.tipAmount ?? 0)}</span>
                      )}
                    </div>
                    {!isFinalised && bill ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {([10, 15, 20] as const).map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            className="rounded-full border border-border bg-card px-2 py-0.5 text-label text-primary hover:bg-surface"
                            onClick={() => {
                              const v = Math.round(bill.subtotal * (pct / 100) * 100) / 100;
                              setTipTouched(true);
                              setTipInput(String(v));
                            }}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <Divider className="my-4" />

                  <div className="flex justify-between gap-2">
                    <span className="text-lg font-semibold text-primary">Total</span>
                    <span className="text-xl font-bold text-primary">{formatCurrency(displayGrandTotal)}</span>
                  </div>

                  {!isFinalised ? (
                    <Button
                      type="button"
                      className="mt-4 w-full"
                      loading={finaliseMutation.isPending}
                      disabled={chargeMutation.isPending}
                      onClick={() => finaliseMutation.mutate()}
                    >
                      Finalise bill
                    </Button>
                  ) : outletId && order.gstInvoiceNumber ? (
                    <div className="flex min-h-0 flex-1 flex-col">
                      <div className="min-h-0 flex-1 overflow-y-auto pt-2">
                        <PaymentPanel
                          orderId={orderId}
                          outletId={outletId}
                          gstInvoiceNumber={order.gstInvoiceNumber}
                          orderStatus={order.status}
                          billSubtotal={bill.subtotal}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        className="mt-4 w-full shrink-0"
                        onClick={() => navigate("/app/orders/active")}
                      >
                        Back to orders
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-4 text-body text-muted">Select an outlet to record payments.</p>
                  )}
                </>
              )}
            </Card>
          </section>
        </div>
      )}
    </div>
  );
}
