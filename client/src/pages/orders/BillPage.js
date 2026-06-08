import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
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
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useInvoicePdfActions } from "../../hooks/useInvoicePdfActions";
const STAFF_PROMO_PICK_EDITABLE_STATUSES = new Set([
    "created",
    "sent_to_kitchen",
    "preparing",
    "ready",
    "served",
]);
function promoAppliesToLabelBill(appliesTo) {
    if (appliesTo === "all_items")
        return "Applies to all menu items.";
    if (appliesTo === "category")
        return "Applies to selected categories.";
    return "Applies to specific menu items.";
}
function promoApplyModeExplainBill(mode) {
    return mode === "per_line"
        ? "Computes a discount on each matching line (several discount rows on the bill)."
        : "One discount on the combined eligible subtotal (single row on the bill).";
}
function billItemMergeKey(it) {
    const aids = [...it.addons.map((a) => a.addonOptionId)].sort().join("\0");
    const notes = (it.notes ?? "").trim();
    return `${it.menuItemId}|${it.variantId ?? ""}|${aids}|${notes}`;
}
function addonSummary(addons) {
    if (addons.length === 0)
        return null;
    return addons.map((a) => a.name).join(", ");
}
function discountDescription(d) {
    if (d.reason?.trim())
        return d.reason.trim();
    return d.label;
}
/** Promo-backed discount lines (label usually starts with “Promo:”). */
function isPromoDiscount(d) {
    if (d.promoRuleId)
        return true;
    const hint = `${d.label} ${d.reason ?? ""}`.toLowerCase();
    return hint.includes("promo rule") || hint.includes("auto promo");
}
function isManagerRole(role) {
    return role === "manager" || role === "owner";
}
function useNarrowBilling() {
    const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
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
    return (_jsxs("div", { className: "animate-pulse space-y-4 p-4", children: [_jsx("div", { className: "h-6 w-40 rounded bg-surface" }), _jsx("div", { className: "space-y-3", children: [1, 2, 3].map((i) => (_jsxs("div", { className: "flex justify-between gap-4 border-b border-border pb-3", children: [_jsxs("div", { className: "flex-1 space-y-2", children: [_jsx("div", { className: "h-4 max-w-xs rounded bg-surface w-[60%]" }), _jsx("div", { className: "h-3 max-w-[200px] rounded bg-surface w-[45%]" })] }), _jsx("div", { className: "h-4 w-16 rounded bg-surface" })] }, i))) }), _jsx("div", { className: "h-px w-full bg-border" }), _jsx("div", { className: "h-4 w-full rounded bg-surface" }), _jsx("div", { className: "h-4 w-2/3 rounded bg-surface" })] }));
}
export function BillPage() {
    const { orderId } = useParams();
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
    const [discountType, setDiscountType] = useState("percentage");
    const [discountScope, setDiscountScope] = useState("order_level");
    const [discountValue, setDiscountValue] = useState("");
    const [discountReason, setDiscountReason] = useState("");
    const [discountItemId, setDiscountItemId] = useState("");
    const [managerPin, setManagerPin] = useState("");
    const [pinError, setPinError] = useState(null);
    const [optimisticCharges, setOptimisticCharges] = useState({});
    const [linkOpen, setLinkOpen] = useState(false);
    const [customerSearch, setCustomerSearch] = useState("");
    const [redeemPoints, setRedeemPoints] = useState("");
    const [redeemError, setRedeemError] = useState(null);
    const debouncedCustomerSearch = useDebouncedValue(customerSearch, 300);
    const discountFormRef = useRef(null);
    const orderIdIsValidUuid = useMemo(() => (orderId ? z.string().uuid().safeParse(orderId).success : false), [orderId]);
    const detailQuery = useQuery({
        queryKey: orderId ? queryKeys.orders.detail(orderId) : ["orders", "detail", "none"],
        queryFn: async () => {
            const res = await api.get(`/orders/${orderId}`);
            return res.data;
        },
        enabled: Boolean(orderId && orderIdIsValidUuid),
    });
    const order = detailQuery.data;
    const isFinalised = Boolean(order?.gstInvoiceNumber ?? null);
    const invoicePdf = useInvoicePdfActions(orderId, { prefetch: isFinalised });
    const canEditStaffPromosOnBill = useMemo(() => {
        if (!order)
            return false;
        if (isFinalised)
            return false;
        return STAFF_PROMO_PICK_EDITABLE_STATUSES.has(order.status);
    }, [order, isFinalised]);
    const staffPickableQuery = useQuery({
        queryKey: outletId ? queryKeys.orders.staffPickablePromos(outletId) : ["orders", "staffPickablePromos", "none"],
        queryFn: async () => {
            const res = await api.get("/orders/staff-pickable-promos");
            return res.data;
        },
        enabled: Boolean(orderIdIsValidUuid && outletId && canTakeOrders && canEditStaffPromosOnBill && order && order.status !== "cancelled"),
    });
    const staffPromoPatchMutation = useMutation({
        mutationFn: async (ids) => {
            if (!orderId)
                throw new Error("Missing order");
            const res = await api.patch(`/orders/${orderId}/staff-promo-picks`, {
                staffSelectedPromoRuleIds: ids,
            });
            return res.data;
        },
        onSuccess: (data) => {
            if (orderId) {
                queryClient.setQueryData(queryKeys.orders.detail(orderId), data);
                void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
            }
            if (outletId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
            const rows = data.promoApplied;
            if (rows?.length) {
                const lines = rows.map((p) => `${p.name} (${formatCurrency(p.amount)})`);
                emitToast(`Promo updated: ${lines.join(" · ")}`, "info");
            }
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const billQuery = useQuery({
        queryKey: orderId ? queryKeys.orders.bill(orderId) : ["orders", "bill", "none"],
        queryFn: async () => {
            const res = await api.get(`/orders/${orderId}/bill`);
            return res.data;
        },
        enabled: Boolean(orderIdIsValidUuid && orderId && order && order.status !== "cancelled"),
    });
    const customerSearchQuery = useQuery({
        queryKey: queryKeys.customerSearch(useAuthStore.getState().user?.merchant_id ?? "none", debouncedCustomerSearch),
        queryFn: async () => (await api.get("/customers/search", { params: { q: debouncedCustomerSearch } })).data,
        enabled: Boolean(linkOpen && debouncedCustomerSearch.trim().length >= 2),
    });
    const linkedCustomerDetailQuery = useQuery({
        queryKey: order?.customer?.id ? queryKeys.customerDetail(order.customer.id) : ["customerDetail", "none"],
        queryFn: async () => (await api.get(`/customers/${order?.customer?.id}`)).data,
        enabled: Boolean(order?.customer?.id),
    });
    const paymentsQuery = useQuery({
        queryKey: orderId ? queryKeys.orders.payments(orderId) : ["orders", "payments", "none"],
        queryFn: async () => (await api.get(`/payments/${orderId}`)).data,
        enabled: Boolean(orderId),
    });
    const linkCustomerMutation = useMutation({
        mutationFn: async (customerId) => {
            if (!orderId)
                throw new Error("Missing order");
            return (await api.post(`/orders/${orderId}/link-customer`, { customerId })).data;
        },
        onSuccess: (data) => {
            if (!orderId)
                return;
            queryClient.setQueryData(queryKeys.orders.detail(orderId), data);
            setLinkOpen(false);
            setCustomerSearch("");
            emitToast("Customer linked.", "info");
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const unlinkCustomerMutation = useMutation({
        mutationFn: async () => {
            if (!orderId)
                throw new Error("Missing order");
            return (await api.post(`/orders/${orderId}/unlink-customer`)).data;
        },
        onSuccess: (data) => {
            if (!orderId)
                return;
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
        mutationFn: async (pointsToRedeem) => {
            if (!orderId || !order?.customer?.id)
                throw new Error("Customer not linked");
            return (await api.post(`/customers/${order.customer.id}/loyalty/redeem`, {
                orderId,
                pointsToRedeem,
            })).data;
        },
        onSuccess: () => {
            if (!orderId)
                return;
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
        mutationFn: async (paymentId) => {
            if (!authUser?.staff_id)
                throw new Error("Current user staff ID missing.");
            const payment = (paymentsQuery.data?.payments ?? []).find((p) => p.id === paymentId);
            if (!payment)
                throw new Error("Redemption payment not found.");
            return (await api.post(`/payments/${paymentId}/refund`, {
                refundAmount: payment.amount,
                refundMode: "store_credit",
                reason: "Customer chose not to use loyalty redemption",
                authorizedBy: authUser.staff_id,
            })).data;
        },
        onSuccess: () => {
            if (!orderId)
                return;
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
        if (!bill)
            return 0;
        return bill.totalAmount - bill.tipAmount;
    }, [bill]);
    const displayGrandTotal = useMemo(() => {
        if (isFinalised && order)
            return order.grandTotal;
        return baseTotalNoTip + tipNum;
    }, [isFinalised, order, baseTotalNoTip, tipNum]);
    const preferences = usePreferences();
    const loyaltyRedeemRate = Number(preferences.loyaltyRedeemRate ?? 0);
    const loyaltyMinRedeem = Number(preferences.loyaltyMinRedeem ?? 0);
    const loyaltyEnabled = Boolean(preferences.loyaltyEnabled ?? false);
    const linkedCustomerTier = (linkedCustomerDetailQuery.data?.loyaltyTier ?? order?.customer?.loyaltyTier ?? null);
    const linkedCustomerPoints = Number(linkedCustomerDetailQuery.data?.loyaltyPoints ??
        order?.customer?.loyaltyPoints ??
        0);
    const redeemPointsNum = Math.floor(Number(redeemPoints || 0));
    const redeemValue = Math.max(0, redeemPointsNum * loyaltyRedeemRate);
    const appliedRedeemPayment = (paymentsQuery.data?.payments ?? []).find((p) => p.paymentMode === "wallet" && !p.isTip && (p.refunds?.length ?? 0) === 0);
    const canAuthorizeUndo = isManagerRole(String(authUser?.role ?? ""));
    const showLoyaltyBlock = loyaltyEnabled && Boolean(order?.customer) && order?.status !== "completed" && order?.status !== "cancelled";
    const canApplyRedeem = Boolean(order?.status === "billed");
    const gstModeLabel = useMemo(() => {
        if (!bill?.lines?.length)
            return { variant: "neutral", text: "No GST on items" };
        const igst = bill.lines.some((l) => l.taxMode === "igst");
        if (igst)
            return { variant: "warning", text: "Inter-state — IGST applicable" };
        const gst = bill.lines.some((l) => l.taxMode === "cgst_sgst");
        if (gst)
            return { variant: "neutral", text: "Intra-state — CGST+SGST" };
        return { variant: "neutral", text: "No GST on items" };
    }, [bill]);
    const lineById = useMemo(() => {
        const m = new Map();
        if (bill)
            for (const l of bill.lines)
                m.set(l.orderItemId, l);
        return m;
    }, [bill]);
    const mergedBillRows = useMemo(() => {
        if (!order)
            return [];
        const acc = new Map();
        for (const it of order.items) {
            const k = billItemMergeKey(it);
            const bl = lineById.get(it.id);
            const lt = bl?.lineTotalWithTax ?? it.lineTotal;
            const cur = acc.get(k);
            if (cur) {
                cur.quantity += it.quantity;
                cur.lineTotalWithTax += lt;
            }
            else {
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
        mutationFn: async (p) => {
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
            if (orderId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
        },
    });
    const removeDiscountMutation = useMutation({
        mutationFn: async (discountId) => {
            await api.delete(`/orders/${orderId}/discounts/${discountId}`);
        },
        onSuccess: () => {
            if (orderId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const addDiscountMutation = useMutation({
        mutationFn: async (body) => {
            await api.post(`/orders/${orderId}/discount`, body);
        },
        onSuccess: () => {
            if (orderId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.orders.bill(orderId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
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
            const res = await api.post(`/orders/${orderId}/bill/finalise`, {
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
        if (!discountOpen)
            return;
        const onKey = (e) => {
            if (e.key === "Escape")
                dismissDiscountForm();
        };
        const onDown = (e) => {
            if (discountFormRef.current && !discountFormRef.current.contains(e.target)) {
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
        if (!orderId)
            return;
        const val = parseFloat(discountValue);
        if (!Number.isFinite(val) || val <= 0) {
            emitToast("Enter a valid discount value.", "info");
            return;
        }
        if (discountScope === "item_level" && !discountItemId) {
            emitToast("Select an item for this discount.", "info");
            return;
        }
        const needsPin = discountPolicy?.discountRequiresManager === true &&
            discountType === "percentage" &&
            val > (discountPolicy.discountManagerThresholdPercent ?? 10);
        let authorizedBy = null;
        if (needsPin) {
            if (managerPin.length !== 4) {
                emitToast("Enter the manager PIN (4 digits).", "info");
                return;
            }
            if (!outletId)
                return;
            setPinError(null);
            try {
                const res = await api.post("/auth/pin-login", {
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
            }
            catch (e) {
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
        if (!bill)
            return [];
        return bill.gstSlabSummary.filter((r) => Math.abs(r.cgst) > 0.001 ||
            Math.abs(r.sgst) > 0.001 ||
            Math.abs(r.igst) > 0.001 ||
            Math.abs(r.cess) > 0.001);
    }, [bill]);
    if (!orderId) {
        return (_jsxs("div", { className: "p-4", children: [_jsx("p", { className: "text-body text-muted", children: "Missing order." }), _jsx(Button, { type: "button", variant: "secondary", className: "mt-4", onClick: () => navigate("/app/orders/active"), children: "Back to orders" })] }));
    }
    if (!orderIdIsValidUuid) {
        return (_jsxs("div", { className: "p-4", children: [_jsx("p", { className: "text-body text-danger", children: "Invalid order link." }), _jsxs("p", { className: "mt-2 text-body text-muted", children: ["The URL must include a valid order ID. Paths such as", " ", _jsx("code", { className: "rounded bg-surface px-1 py-0.5 text-label", children: "/orders/new/bill" }), " are not valid \u2014 create the order and open Bill from the order screen."] }), _jsx(Button, { type: "button", variant: "secondary", className: "mt-4", onClick: () => navigate("/app/orders/active"), children: "Back to orders" })] }));
    }
    return (_jsxs("div", { className: "flex min-h-0 flex-1 flex-col bg-background", children: [_jsxs("header", { className: "flex shrink-0 items-center gap-3 border-b border-border px-4 py-3", children: [_jsxs(Button, { type: "button", variant: "ghost", size: "sm", className: "gap-1 px-2", onClick: () => navigate(`/app/orders/${orderId}`), children: [_jsx(ArrowLeft, { className: "h-4 w-4" }), "Order"] }), _jsx("h1", { className: "text-lg font-semibold text-primary", children: "Bill" })] }), detailQuery.isLoading ? (_jsx("div", { className: "flex flex-1 items-center justify-center", children: _jsx(Spinner, {}) })) : detailQuery.isError || !order ? (_jsxs("div", { className: "p-4", children: [_jsx("p", { className: "text-body text-danger", children: "Could not load order." }), _jsx(Button, { type: "button", variant: "secondary", className: "mt-4", onClick: () => navigate("/app/orders/active"), children: "Back to orders" })] })) : order.status === "cancelled" ? (_jsxs("div", { className: "p-4", children: [_jsx("p", { className: "text-body text-muted", children: "This order was cancelled." }), _jsx(Button, { type: "button", variant: "secondary", className: "mt-4", onClick: () => navigate("/app/orders/active"), children: "Back to orders" })] })) : (_jsxs("div", { className: cn("flex min-h-0 flex-1 gap-4 overflow-hidden p-4", narrow ? "flex-col" : "flex-row"), children: [_jsxs("section", { className: cn("flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card", narrow ? "max-h-[50vh] w-full" : "w-full max-w-none lg:w-[55%]"), children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 border-b border-border px-4 py-3", children: [_jsx(Badge, { variant: gstModeLabel.variant === "warning" ? "warning" : "neutral", children: gstModeLabel.text }), !order.customer ? _jsx(Button, { type: "button", variant: "ghost", size: "sm", className: "text-muted", onClick: () => setLinkOpen((v) => !v), children: "Link customer" }) : null, order.customer ? (_jsxs("div", { className: "ml-auto flex items-center gap-2", children: [_jsx("span", { className: "text-label text-muted", children: order.customer.fullName }), linkedCustomerTier ? (loyaltyEnabled ? (_jsx("span", { className: `rounded px-2 py-0.5 text-label ${loyaltyTierClass(linkedCustomerTier)}`, children: linkedCustomerTier })) : null) : null, _jsx(Button, { type: "button", variant: "ghost", size: "sm", className: "text-muted", loading: unlinkCustomerMutation.isPending, onClick: () => unlinkCustomerMutation.mutate(), children: "Remove customer" })] })) : null] }), linkOpen && !order.customer ? (_jsxs("div", { className: "border-b border-border px-4 py-3", children: [_jsx(Input, { placeholder: "Search customer by mobile or name", value: customerSearch, onChange: (e) => setCustomerSearch(e.target.value) }), _jsxs("div", { className: "mt-2 space-y-1", children: [(customerSearchQuery.data ?? []).map((c) => (_jsxs("button", { type: "button", className: "flex w-full items-center justify-between rounded border border-border px-2 py-1 text-left hover:bg-surface", onClick: () => linkCustomerMutation.mutate(c.id), children: [_jsxs("span", { className: "text-body text-primary", children: [c.name, " \u00B7 ", c.mobile] }), loyaltyEnabled ? (_jsxs("span", { className: `rounded px-2 py-0.5 text-label ${loyaltyTierClass(c.loyaltyTier)}`, style: loyaltyTierBadgeStyle(c.loyaltyTierColor), children: [c.loyaltyTier, " \u00B7 ", c.loyaltyPoints, " pts"] })) : null] }, c.id))), customerSearchQuery.isFetching ? _jsx("p", { className: "text-label text-muted", children: "Searching\u2026" }) : null] })] })) : null, showLoyaltyBlock ? (_jsxs("div", { className: "border-b border-border px-4 py-3", children: [_jsx("h4", { className: "text-label font-semibold text-primary", children: "Redeem Loyalty Points" }), _jsxs("p", { className: "mt-1 text-label text-muted", children: ["Balance: ", linkedCustomerPoints, " points \u00B7 Value: ", formatCurrency(linkedCustomerPoints * loyaltyRedeemRate)] }), _jsxs("p", { className: "text-label text-muted", children: ["Minimum redeem: ", loyaltyMinRedeem, " points"] }), !canApplyRedeem ? (_jsx("p", { className: "mt-1 text-label text-muted", children: "Finalise the bill first to redeem points." })) : null, _jsxs("div", { className: "mt-2 flex items-center gap-2", children: [_jsx(Input, { className: "w-40", placeholder: "Points to redeem", value: redeemPoints, disabled: !canApplyRedeem, onChange: (e) => {
                                                    setRedeemPoints(e.target.value.replace(/\D/g, ""));
                                                    setRedeemError(null);
                                                } }), _jsx(Button, { type: "button", size: "sm", disabled: !canApplyRedeem, loading: redeemMutation.isPending, onClick: () => {
                                                    if (!canApplyRedeem)
                                                        return;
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
                                                }, children: "Apply" }), appliedRedeemPayment ? (_jsx(Button, { type: "button", size: "sm", variant: "secondary", disabled: !canAuthorizeUndo, loading: undoRedeemMutation.isPending, onClick: () => undoRedeemMutation.mutate(appliedRedeemPayment.id), title: !canAuthorizeUndo ? "Manager/Owner required to remove applied redemption." : undefined, children: "Remove applied redemption" })) : null] }), _jsxs("p", { className: "mt-1 text-label text-muted", children: ["= ", formatCurrency(redeemValue), " off your bill"] }), appliedRedeemPayment ? (_jsxs("p", { className: "mt-1 text-label text-muted", children: ["Applied: ", formatCurrency(appliedRedeemPayment.amount), " via wallet payment."] })) : null, !canAuthorizeUndo && appliedRedeemPayment ? (_jsx("p", { className: "mt-1 text-label text-muted", children: "Ask manager/owner to remove applied redemption." })) : null, redeemError ? _jsx("p", { className: "mt-1 text-label text-danger", children: redeemError }) : null] })) : null, _jsxs("div", { className: "min-h-0 flex-1 overflow-y-auto", children: [staffPickableQuery.data &&
                                        staffPickableQuery.data.length > 0 &&
                                        canEditStaffPromosOnBill &&
                                        canTakeOrders ? (_jsxs("div", { className: "border-b border-border p-4", children: [_jsx("h3", { className: "mb-2 text-label font-semibold text-primary", children: "Promotions" }), _jsx("p", { className: "mb-3 text-[12px] leading-snug text-muted", children: "Same rules as Promo rules in settings \u2014 nothing applies until you add it here. Adjust if the bill preview fails or discounts look wrong." }), _jsx("ul", { className: "space-y-3", children: staffPickableQuery.data.map((p) => {
                                                    const picks = order.staffPromoPickIds ?? [];
                                                    const onOrder = picks.includes(p.id);
                                                    const offLabel = p.discountType === "percentage"
                                                        ? `${p.discountValue}% off`
                                                        : `${formatCurrency(p.discountValue)} off`;
                                                    const mode = p.applyMode === "per_line" ? "per_line" : "order_once";
                                                    return (_jsxs("li", { className: "rounded-lg border border-border bg-surface/50 px-3 py-2.5", children: [_jsx("p", { className: "text-body font-semibold text-primary", children: p.name }), _jsx("p", { className: "mt-0.5 text-body text-muted", children: offLabel }), _jsx("p", { className: "mt-1 text-[11px] leading-snug text-muted", children: promoAppliesToLabelBill(p.appliesTo) }), _jsx("p", { className: "mt-1 text-[11px] leading-snug text-muted", children: promoApplyModeExplainBill(mode) }), _jsx("div", { className: "mt-2", children: onOrder ? (_jsx(Button, { type: "button", size: "sm", variant: "secondary", disabled: staffPromoPatchMutation.isPending, onClick: () => {
                                                                        const next = picks.filter((id) => id !== p.id);
                                                                        staffPromoPatchMutation.mutate(next);
                                                                    }, children: "Remove from order" })) : (_jsx(Button, { type: "button", size: "sm", disabled: staffPromoPatchMutation.isPending, onClick: () => {
                                                                        const next = [...new Set([...picks, p.id])];
                                                                        staffPromoPatchMutation.mutate(next);
                                                                    }, children: "Add to order" })) })] }, p.id));
                                                }) })] })) : null, billQuery.isLoading ? (_jsx(BillSkeleton, {})) : billQuery.isError ? (_jsx("p", { className: "p-4 text-body text-danger", children: "Could not load bill preview." })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: "p-4", children: _jsx("ul", { className: "space-y-4", children: mergedBillRows.map((it) => {
                                                        const sum = addonSummary(it.addons);
                                                        return (_jsxs("li", { className: "flex gap-4 border-b border-border/80 pb-4 last:border-0 last:pb-0", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "font-medium text-primary", children: it.menuItemName }), it.variantName ? (_jsx("p", { className: "text-label text-muted", children: it.variantName })) : null, sum ? _jsx("p", { className: "text-label text-muted", children: sum }) : null] }), _jsxs("div", { className: "shrink-0 text-right text-body", children: [_jsxs("p", { className: "text-muted", children: ["\u00D7", it.quantity] }), _jsx("p", { className: "text-muted", children: formatCurrency(it.unitPrice) }), _jsx("p", { className: "mt-1 font-semibold text-primary", children: formatCurrency(it.lineTotalWithTax) })] })] }, it.mergeKey));
                                                    }) }) }), _jsx(Divider, {}), _jsxs("div", { className: "p-4", children: [_jsx("h3", { className: "mb-3 text-label font-semibold text-primary", children: "Discounts" }), _jsx("ul", { className: "space-y-2", children: order.discounts.map((d) => {
                                                            const promo = isPromoDiscount(d);
                                                            return (_jsxs("li", { className: "flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsxs("p", { className: "text-body text-primary", children: ["\u2212 ", discountDescription(d)] }), promo ? (_jsx(Badge, { variant: "neutral", className: "text-[10px] uppercase", children: d.promoRuleId ? "Promo" : "Auto" })) : null] }), _jsxs("p", { className: "text-label text-muted", children: ["\u2212", formatCurrency(d.amount)] })] }), !isFinalised && ((!promo && canApplyDiscount) || (promo && canRemovePromoOnBill)) ? (_jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface hover:text-danger", "aria-label": promo ? "Remove promo" : "Remove discount", disabled: removeDiscountMutation.isPending, onClick: () => removeDiscountMutation.mutate(d.id), children: _jsx(Trash2, { className: "h-4 w-4" }) })) : null] }, d.id));
                                                        }) }), canApplyDiscount && !isFinalised ? (_jsx("div", { className: "mt-3", children: !discountOpen ? (_jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => setDiscountOpen(true), children: "Add discount" })) : (_jsxs("div", { ref: discountFormRef, className: "mt-2 space-y-3 rounded-lg border border-border bg-surface/50 p-3", children: [_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx("span", { className: "w-full text-label text-muted", children: "Discount type" }), ["percentage", "flat"].map((t) => (_jsx(Button, { type: "button", size: "sm", variant: discountType === t ? "primary" : "secondary", onClick: () => setDiscountType(t), children: t === "percentage" ? "Percentage" : "Flat amount" }, t)))] }), _jsx(Input, { label: discountType === "percentage" ? "Value (%)" : "Amount", inputMode: "decimal", value: discountValue, onChange: (e) => setDiscountValue(e.target.value), placeholder: discountType === "percentage" ? "e.g. 10" : "e.g. 50" }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx("span", { className: "w-full text-label text-muted", children: "Apply to" }), _jsx(Button, { type: "button", size: "sm", variant: discountScope === "order_level" ? "primary" : "secondary", onClick: () => setDiscountScope("order_level"), children: "Entire order" }), _jsx(Button, { type: "button", size: "sm", variant: discountScope === "item_level" ? "primary" : "secondary", onClick: () => setDiscountScope("item_level"), children: "Specific item" })] }), discountScope === "item_level" ? (_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Item" }), _jsxs("select", { className: "w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary", value: discountItemId, onChange: (e) => setDiscountItemId(e.target.value), children: [_jsx("option", { value: "", children: "Select\u2026" }), order.items.map((it) => (_jsxs("option", { value: it.id, children: [it.menuItemName, it.variantName ? ` — ${it.variantName}` : ""] }, it.id)))] })] })) : null, _jsx(Input, { label: "Reason (optional)", value: discountReason, onChange: (e) => setDiscountReason(e.target.value) }), discountPolicy?.discountRequiresManager &&
                                                                    discountType === "percentage" &&
                                                                    parseFloat(discountValue) > (discountPolicy.discountManagerThresholdPercent ?? 10) ? (_jsxs("div", { className: "rounded-lg border border-border bg-card p-3", children: [_jsx("p", { className: "text-body text-primary", children: "Manager authorisation" }), _jsx(Input, { className: "mt-2", label: "Manager PIN", type: "password", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 4, value: managerPin, onChange: (e) => setManagerPin(e.target.value.replace(/\D/g, "").slice(0, 4)) }), pinError ? _jsx("p", { className: "mt-2 text-body text-danger", children: pinError }) : null] })) : null, _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => dismissDiscountForm(), children: "Cancel" }), _jsx(Button, { type: "button", size: "sm", loading: addDiscountMutation.isPending, onClick: () => void submitDiscount(), children: "Apply" })] })] })) })) : null] }), bill && bill.additionalChargeOptions.length > 0 ? (_jsxs(_Fragment, { children: [_jsx(Divider, {}), _jsxs("div", { className: "p-4", children: [_jsx("h3", { className: "mb-3 text-label font-semibold text-primary", children: "Additional charges" }), _jsx("ul", { className: "space-y-3", children: bill.additionalChargeOptions.map((ch) => {
                                                                    const applied = optimisticCharges[ch.chargeId] ?? ch.isApplied;
                                                                    return (_jsxs("li", { className: cn("flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2", !applied && "opacity-70"), children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: cn("font-medium text-primary", !applied && "text-muted line-through decoration-muted"), children: ch.name }), _jsxs("p", { className: "text-label text-muted", children: [formatCurrency(ch.amountIfApplied), ch.isTaxable ? ` + tax ${formatCurrency(ch.taxIfApplied)}` : ""] })] }), _jsx(Toggle, { checked: applied, disabled: isFinalised || chargeMutation.isPending, loading: chargeMutation.isPending, "aria-label": `Toggle ${ch.name}`, onChange: (next) => {
                                                                                    if (isFinalised)
                                                                                        return;
                                                                                    chargeMutation.mutate({ chargeId: ch.chargeId, isApplied: next });
                                                                                } })] }, ch.chargeId));
                                                                }) })] })] })) : null] }))] })] }), _jsx("section", { className: cn("flex min-h-0 flex-col", narrow ? "w-full" : "w-full lg:w-[45%] lg:max-w-md"), children: _jsxs(Card, { className: cn("flex min-h-0 flex-1 flex-col overflow-hidden p-4", isFinalised && "min-h-[320px]", chargeMutation.isPending && "opacity-70"), children: [isFinalised && order.gstInvoiceNumber ? (_jsxs("div", { className: "mb-4 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2", children: [_jsx("p", { className: "text-label text-muted", children: "Invoice" }), _jsxs("p", { className: "text-lg font-bold text-primary", children: ["#", order.gstInvoiceNumber] }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", className: "mt-2 w-full", loading: invoicePdf.isGeneratingClient, disabled: invoicePdf.isDownloadingServer, onClick: () => void invoicePdf.downloadClientPdf().catch((e) => emitToast(getApiErrorMessage(e))), children: "Download invoice" }), _jsx("button", { type: "button", className: "mt-1.5 w-full text-center text-label text-muted underline-offset-2 hover:text-accent hover:underline disabled:opacity-50", disabled: invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer, onClick: () => void invoicePdf.downloadServerPdf().catch((e) => emitToast(getApiErrorMessage(e))), children: invoicePdf.isDownloadingServer ? "Downloading…" : "Get PDF from server" }), _jsx("button", { type: "button", className: "mt-1.5 w-full text-center text-[11px] text-muted hover:text-primary disabled:opacity-50", disabled: invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer, onClick: () => void invoicePdf.openClientPdf().catch((e) => emitToast(getApiErrorMessage(e))), children: "Open print view" })] })) : null, billQuery.isLoading || !bill ? (_jsx("div", { className: "flex flex-1 items-center justify-center py-12", children: _jsx(Spinner, {}) })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "space-y-2 text-body", children: [_jsxs("div", { className: "flex justify-between gap-2", children: [_jsx("span", { className: "text-muted", children: "Subtotal" }), _jsx("span", { className: "font-medium text-primary", children: formatCurrency(bill.subtotal) })] }), _jsxs("div", { className: "flex justify-between gap-2", children: [_jsx("span", { className: "text-muted", children: "Discount" }), _jsxs("span", { className: bill.discountAmount > 0 ? "font-medium text-danger" : "text-primary", children: [bill.discountAmount > 0 ? "−" : "", formatCurrency(bill.discountAmount)] })] }), _jsxs("div", { className: "flex justify-between gap-2", children: [_jsx("span", { className: "text-muted", children: "Taxable amount" }), _jsx("span", { className: "font-medium text-primary", children: formatCurrency(bill.taxableAmount) })] }), slabRows.length > 0 ? (_jsx("div", { className: "space-y-1 pt-1", children: slabRows.map((row) => (_jsxs("div", { className: "flex justify-between gap-2 text-label text-muted", children: [_jsx("span", { children: row.slabLabel }), _jsxs("span", { children: [row.igst > 0.001
                                                                        ? `IGST ${formatCurrency(row.igst)}`
                                                                        : `CGST ${formatCurrency(row.cgst)} · SGST ${formatCurrency(row.sgst)}`, row.cess > 0.001 ? ` · Cess ${formatCurrency(row.cess)}` : ""] })] }, row.slabLabel))) })) : null, _jsxs("div", { className: "flex justify-between gap-2", children: [_jsx("span", { className: "text-muted", children: "Tax total" }), _jsx("span", { className: "font-medium text-primary", children: formatCurrency(bill.taxAmount) })] }), (bill.additionalCharges > 0 || bill.additionalChargesTax > 0) && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex justify-between gap-2", children: [_jsx("span", { className: "text-muted", children: "Additional charges" }), _jsx("span", { className: "font-medium text-primary", children: formatCurrency(bill.additionalCharges) })] }), bill.additionalChargesTax > 0 ? (_jsxs("div", { className: "flex justify-between gap-2 text-label text-muted", children: [_jsx("span", { children: "Tax on charges" }), _jsx("span", { children: formatCurrency(bill.additionalChargesTax) })] })) : null] })), _jsxs("div", { className: "flex items-center justify-between gap-2 pt-1", children: [_jsx("span", { className: "text-muted", children: "Tip" }), !isFinalised ? (_jsxs("div", { className: "flex max-w-[140px] items-center gap-1 rounded-lg border border-border bg-card px-2", children: [_jsx("span", { className: "text-muted", children: "\u20B9" }), _jsx("input", { className: "w-full min-w-0 border-0 bg-transparent py-1.5 text-right text-body text-primary outline-none", inputMode: "decimal", value: tipInput, onChange: (e) => {
                                                                        setTipTouched(true);
                                                                        setTipInput(e.target.value);
                                                                    }, placeholder: "0" })] })) : (_jsx("span", { className: "font-medium text-primary", children: formatCurrency(order.tipAmount ?? 0) }))] }), !isFinalised && bill ? (_jsx("div", { className: "flex flex-wrap gap-1.5 pt-1", children: [10, 15, 20].map((pct) => (_jsxs("button", { type: "button", className: "rounded-full border border-border bg-card px-2 py-0.5 text-label text-primary hover:bg-surface", onClick: () => {
                                                            const v = Math.round(bill.subtotal * (pct / 100) * 100) / 100;
                                                            setTipTouched(true);
                                                            setTipInput(String(v));
                                                        }, children: [pct, "%"] }, pct))) })) : null] }), _jsx(Divider, { className: "my-4" }), _jsxs("div", { className: "flex justify-between gap-2", children: [_jsx("span", { className: "text-lg font-semibold text-primary", children: "Total" }), _jsx("span", { className: "text-xl font-bold text-primary", children: formatCurrency(displayGrandTotal) })] }), !isFinalised ? (_jsx(Button, { type: "button", className: "mt-4 w-full", loading: finaliseMutation.isPending, disabled: chargeMutation.isPending, onClick: () => finaliseMutation.mutate(), children: "Finalise bill" })) : outletId && order.gstInvoiceNumber ? (_jsxs("div", { className: "flex min-h-0 flex-1 flex-col", children: [_jsx("div", { className: "min-h-0 flex-1 overflow-y-auto pt-2", children: _jsx(PaymentPanel, { orderId: orderId, outletId: outletId, gstInvoiceNumber: order.gstInvoiceNumber, orderStatus: order.status, billSubtotal: bill.subtotal }) }), _jsx(Button, { type: "button", variant: "ghost", className: "mt-4 w-full shrink-0", onClick: () => navigate("/app/orders/active"), children: "Back to orders" })] })) : (_jsx("p", { className: "mt-4 text-body text-muted", children: "Select an outlet to record payments." }))] }))] }) })] }))] }));
}
