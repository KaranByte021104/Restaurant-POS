import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banknote, Building2, CheckCircle2, CreditCard, Landmark, Plus, Smartphone, Ticket, Trash2, Wallet, } from "lucide-react";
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
const MODE_TILES = [
    { id: "cash", label: "Cash", Icon: Banknote },
    { id: "card", label: "Card", Icon: CreditCard },
    { id: "upi", label: "UPI", Icon: Smartphone },
    { id: "wallet", label: "Wallet", Icon: Wallet },
    { id: "bnpl", label: "BNPL", Icon: Landmark },
    { id: "voucher", label: "Voucher", Icon: Ticket },
    { id: "custom", label: "Custom", Icon: Building2 },
];
const SPLIT_MODES = [
    { value: "", label: "Mode…" },
    ...MODE_TILES.map((m) => ({ value: m.id, label: m.label })),
];
function newSplitRow() {
    return { key: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, mode: "", amount: "", ref: "", customName: "" };
}
function paymentNetApplied(p) {
    return Math.round((p.amount - (p.changeReturned ?? 0)) * 100) / 100;
}
function isManagerRole(role) {
    return role === "manager" || role === "owner";
}
export function PaymentPanel({ orderId, outletId, gstInvoiceNumber, orderStatus, billSubtotal }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [splitMode, setSplitMode] = useState(false);
    const [selectedMode, setSelectedMode] = useState(null);
    const [amountInput, setAmountInput] = useState("");
    const [referenceInput, setReferenceInput] = useState("");
    const [customNameInput, setCustomNameInput] = useState("");
    const [splitRows, setSplitRows] = useState(() => [newSplitRow()]);
    const [splitErrors, setSplitErrors] = useState({});
    const [tipSkipped, setTipSkipped] = useState(false);
    const [tipInput, setTipInput] = useState("");
    const paymentsQuery = useQuery({
        queryKey: queryKeys.orders.payments(orderId),
        queryFn: async () => {
            const res = await api.get(`/payments/${orderId}`);
            return res.data;
        },
        enabled: Boolean(orderId),
    });
    const paymentsData = paymentsQuery.data;
    const remainingDue = paymentsData?.remainingBalance ?? 0;
    const nonTipPayments = useMemo(() => (paymentsData?.payments ?? []).filter((p) => !p.isTip), [paymentsData?.payments]);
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
        if (selectedMode !== "cash")
            return 0;
        const entered = parseFloat(amountInput.replace(/,/g, ""));
        if (!Number.isFinite(entered))
            return 0;
        return Math.max(0, Math.round((entered - remainingDue) * 100) / 100);
    }, [selectedMode, amountInput, remainingDue]);
    const payMutation = useMutation({
        mutationFn: async () => {
            if (!selectedMode)
                throw new Error("Select a payment mode.");
            const tender = parseFloat(amountInput.replace(/,/g, ""));
            if (!Number.isFinite(tender) || tender <= 0)
                throw new Error("Enter a valid amount.");
            let changeReturned = 0;
            if (selectedMode === "cash") {
                if (tender > remainingDue) {
                    changeReturned = Math.round((tender - remainingDue) * 100) / 100;
                }
            }
            else if (tender > remainingDue + 1.001) {
                throw new Error("Amount cannot exceed the balance due by more than ₹1.");
            }
            const body = {
                orderId,
                paymentMode: selectedMode,
                amount: tender,
                gatewayReference: referenceInput.trim() || null,
            };
            if (selectedMode === "cash")
                body.changeReturned = changeReturned;
            if (selectedMode === "custom")
                body.customModeName = customNameInput.trim() || null;
            const res = await api.post("/payments", body);
            return res.data;
        },
        onSuccess: (data) => {
            queryClient.setQueryData(queryKeys.orders.payments(orderId), (old) => {
                if (!old) {
                    return {
                        orderId,
                        remainingBalance: data.orderStatus === "completed" ? 0 : Math.max(0, remainingDue - paymentNetApplied(data.payment)),
                        payments: [data.payment],
                    };
                }
                const net = paymentNetApplied(data.payment);
                const nextBal = data.orderStatus === "completed" ? 0 : Math.max(0, Math.round((old.remainingBalance - net) * 100) / 100);
                return {
                    ...old,
                    remainingBalance: nextBal,
                    payments: [...old.payments, data.payment],
                };
            });
            queryClient.setQueryData(queryKeys.orders.detail(orderId), (old) => old ? { ...old, status: data.orderStatus } : old);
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
            const errs = {};
            const lines = [];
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
            const res = await api.post("/payments/split", {
                orderId,
                payments: lines,
            });
            return res.data;
        },
        onSuccess: (data) => {
            setSplitErrors({});
            queryClient.setQueryData(queryKeys.orders.payments(orderId), (old) => {
                const tips = (old?.payments ?? []).filter((p) => p.isTip);
                return {
                    orderId,
                    remainingBalance: 0,
                    payments: [...tips, ...data.payments],
                };
            });
            queryClient.setQueryData(queryKeys.orders.detail(orderId), (old) => old ? { ...old, status: data.order?.status ?? "completed" } : old);
            if (outletId) {
                void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
                void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
            }
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.payments(orderId) });
            setSplitRows([newSplitRow()]);
            setSplitMode(false);
            emitToast("Split payment recorded", "info");
        },
        onError: (e) => {
            if (e.message !== "total" && e.message !== "rows")
                emitToast(getApiErrorMessage(e));
        },
    });
    const tipMutation = useMutation({
        mutationFn: async (amount) => {
            const res = await api.post("/payments/tips", { orderId, amount });
            return res.data;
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
            if (left > 0)
                next.amount = left.toFixed(2);
            return [...rows, next];
        });
    }, [remainingDue]);
    const submitSingle = () => {
        payMutation.mutate();
    };
    if (paymentsQuery.isLoading) {
        return (_jsx("div", { className: "flex justify-center py-10", children: _jsx(Spinner, {}) }));
    }
    if (paymentsQuery.isError) {
        return _jsx("p", { className: "text-body text-danger", children: "Could not load payments." });
    }
    return (_jsxs("div", { className: "space-y-6", children: [showPaymentForm ? (_jsxs(_Fragment, { children: [_jsxs("div", { children: [_jsx("p", { className: "text-label font-medium uppercase tracking-wide text-muted", children: "Amount due" }), _jsx("p", { className: "mt-1 text-4xl font-bold tabular-nums text-primary", children: formatCurrency(remainingDue) }), _jsxs("p", { className: "mt-1 text-label text-muted", children: ["Invoice #", gstInvoiceNumber] })] }), !splitMode ? (_jsxs(_Fragment, { children: [_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label font-medium text-muted", children: "Payment mode" }), _jsx("div", { className: "grid grid-cols-4 gap-2", children: MODE_TILES.map(({ id, label, Icon }) => (_jsxs("button", { type: "button", onClick: () => setSelectedMode(id), className: cn("flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center text-label transition-colors", selectedMode === id
                                                ? "border-accent bg-accent/10 text-primary ring-2 ring-accent"
                                                : "border-border bg-card text-muted hover:bg-surface"), children: [_jsx(Icon, { className: "h-5 w-5", strokeWidth: 1.5 }), _jsx("span", { className: "leading-tight", children: label })] }, id))) })] }), _jsx("button", { type: "button", className: "text-body font-medium text-accent underline-offset-2 hover:underline", onClick: () => {
                                    setSplitMode(true);
                                    setSelectedMode(null);
                                    setSplitRows(() => {
                                        const r = newSplitRow();
                                        r.amount = Math.max(0, remainingDue).toFixed(2);
                                        return [r];
                                    });
                                }, children: "Split payment" }), selectedMode ? (_jsxs("div", { className: "space-y-3", children: [_jsx(Input, { label: "Amount received", inputMode: "decimal", value: amountInput, onChange: (e) => setAmountInput(e.target.value) }), selectedMode === "cash" ? (_jsxs("p", { className: "text-body text-primary", children: ["Change to return:", " ", _jsx("span", { className: "font-semibold tabular-nums", children: formatCurrency(cashChange) })] })) : null, (selectedMode === "card" || selectedMode === "upi") && (_jsx(Input, { label: "Reference / Last 4 digits (optional)", value: referenceInput, onChange: (e) => setReferenceInput(e.target.value) })), selectedMode === "custom" && (_jsx(Input, { label: "Payment method name", value: customNameInput, onChange: (e) => setCustomNameInput(e.target.value) })), _jsx(Button, { type: "button", className: "w-full", loading: payMutation.isPending, onClick: () => submitSingle(), children: "Confirm payment" })] })) : null] })) : (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("p", { className: "text-body font-semibold text-primary", children: "Split payment" }), _jsx("button", { type: "button", className: "text-label text-accent hover:underline", onClick: () => {
                                            setSplitMode(false);
                                            setSplitErrors({});
                                        }, children: "Single payment" })] }), _jsxs("p", { className: "text-label text-muted", children: ["Allocated:", " ", _jsx("span", { className: "font-medium text-primary", children: formatCurrency(splitRows.reduce((s, r) => s + (parseFloat(r.amount.replace(/,/g, "")) || 0), 0)) }), " ", "\u00B7 Due: ", _jsx("span", { className: "font-medium", children: formatCurrency(remainingDue) })] }), _jsx("ul", { className: "space-y-3", children: splitRows.map((row) => (_jsxs("li", { className: "rounded-lg border border-border bg-surface/40 p-3", children: [_jsxs("div", { className: "flex flex-wrap items-end gap-2", children: [_jsxs("label", { className: "min-w-[120px] flex-1", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Mode" }), _jsx("select", { className: "h-9 w-full rounded-lg border border-border bg-card px-2 text-body text-primary", value: row.mode, onChange: (e) => setSplitRows((rows) => rows.map((x) => (x.key === row.key ? { ...x, mode: e.target.value } : x))), children: SPLIT_MODES.map((o) => (_jsx("option", { value: o.value, children: o.label }, o.label + o.value))) })] }), _jsxs("label", { className: "w-28", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Amount" }), _jsx("input", { className: "h-9 w-full rounded-lg border border-border bg-card px-2 text-body text-primary", inputMode: "decimal", value: row.amount, onChange: (e) => setSplitRows((rows) => rows.map((x) => (x.key === row.key ? { ...x, amount: e.target.value } : x))) })] }), splitRows.length > 1 ? (_jsx("button", { type: "button", className: "mb-0.5 rounded p-2 text-muted hover:bg-danger/10 hover:text-danger", "aria-label": "Remove row", onClick: () => setSplitRows((rows) => rows.filter((x) => x.key !== row.key)), children: _jsx(Trash2, { className: "h-4 w-4" }) })) : null] }), row.mode === "custom" ? (_jsx(Input, { className: "mt-2", label: "Method name", value: row.customName, onChange: (e) => setSplitRows((rows) => rows.map((x) => (x.key === row.key ? { ...x, customName: e.target.value } : x))) })) : null, (row.mode === "card" || row.mode === "upi") && (_jsx(Input, { className: "mt-2", label: "Reference (optional)", value: row.ref, onChange: (e) => setSplitRows((rows) => rows.map((x) => (x.key === row.key ? { ...x, ref: e.target.value } : x))) })), splitErrors[row.key] ? _jsx("p", { className: "mt-1 text-label text-danger", children: splitErrors[row.key] }) : null] }, row.key))) }), _jsxs(Button, { type: "button", variant: "secondary", size: "sm", className: "gap-1", onClick: addSplitRow, children: [_jsx(Plus, { className: "h-4 w-4" }), "Add row"] }), _jsx(Button, { type: "button", className: "w-full", loading: splitMutation.isPending, onClick: () => splitMutation.mutate(), children: "Confirm split payment" })] }))] })) : null, showCompletion ? (_jsxs("div", { className: "space-y-4", children: [_jsx(Divider, {}), _jsxs("div", { className: "flex items-center gap-2 text-success", children: [_jsx(CheckCircle2, { className: "h-6 w-6 shrink-0", strokeWidth: 1.75 }), _jsx("span", { className: "text-lg font-semibold", children: "Payment complete" })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label font-medium text-muted", children: "Payments" }), _jsx("ul", { className: "space-y-1", children: nonTipPayments.map((p) => (_jsxs("li", { className: "flex justify-between text-body text-primary", children: [_jsx("span", { className: "capitalize", children: p.paymentMode.replace(/_/g, " ") }), _jsx("span", { className: "tabular-nums font-medium", children: formatCurrency(paymentNetApplied(p)) })] }, p.id))) })] }), !tipSkipped ? (_jsxs("div", { className: "rounded-xl border border-border bg-surface/40 p-4", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Add tip (optional)" }), _jsxs("div", { className: "mt-2 flex max-w-xs items-center gap-1 rounded-lg border border-border bg-card px-2", children: [_jsx("span", { className: "text-muted", children: "\u20B9" }), _jsx("input", { className: "w-full min-w-0 border-0 bg-transparent py-2 text-right text-body text-primary outline-none", inputMode: "decimal", value: tipInput, onChange: (e) => setTipInput(e.target.value), placeholder: "0" })] }), _jsx("div", { className: "mt-2 flex flex-wrap gap-1.5", children: [10, 15, 20].map((pct) => (_jsxs("button", { type: "button", className: "rounded-full border border-border bg-card px-2 py-0.5 text-label hover:bg-surface", onClick: () => {
                                        const v = Math.round(billSubtotal * (pct / 100) * 100) / 100;
                                        setTipInput(String(v));
                                    }, children: [pct, "%"] }, pct))) }), _jsxs("div", { className: "mt-3 flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", loading: tipMutation.isPending, onClick: () => {
                                            const n = parseFloat(tipInput.replace(/,/g, ""));
                                            if (!Number.isFinite(n) || n <= 0) {
                                                emitToast("Enter a tip amount.", "info");
                                                return;
                                            }
                                            tipMutation.mutate(n);
                                        }, children: "Add tip" }), _jsx("button", { type: "button", className: "text-body text-muted hover:text-primary", onClick: () => setTipSkipped(true), children: "Skip" })] })] })) : null, _jsxs("div", { className: "flex flex-col gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", className: "w-full", loading: invoicePdf.isGeneratingClient, disabled: invoicePdf.isDownloadingServer, onClick: () => void invoicePdf.downloadClientPdf().catch((e) => emitToast(getApiErrorMessage(e))), children: "Download invoice" }), _jsx("button", { type: "button", className: "w-full text-center text-label text-muted underline-offset-2 hover:text-accent hover:underline disabled:opacity-50", disabled: invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer, onClick: () => void invoicePdf.downloadServerPdf().catch((e) => emitToast(getApiErrorMessage(e))), children: invoicePdf.isDownloadingServer ? "Downloading…" : "Get PDF from server" }), _jsx(Button, { type: "button", className: "w-full", onClick: () => navigate("/app/orders"), children: "New order" })] })] })) : null] }));
}
