import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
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
function refundableOnPayment(p) {
    const ref = (p.refunds ?? []).reduce((s, r) => s + r.amount, 0);
    return Math.round((p.amount - ref) * 100) / 100;
}
function isManagerRole(role) {
    return role === "manager" || role === "owner";
}
export function ReceiptDetailBody({ orderId, outletId, onRefunded, }) {
    const queryClient = useQueryClient();
    const role = useAuthStore((s) => s.user?.role ?? "");
    const canRefund = isManagerRole(role);
    const [expandPid, setExpandPid] = useState(null);
    const [refundAmt, setRefundAmt] = useState("");
    const [refundMode, setRefundMode] = useState("cash");
    const [refundReason, setRefundReason] = useState("");
    const [managerPin, setManagerPin] = useState("");
    const [pinError, setPinError] = useState(null);
    const detailQuery = useQuery({
        queryKey: queryKeys.orders.detail(orderId),
        queryFn: async () => {
            const res = await api.get(`/orders/${orderId}`);
            return res.data;
        },
    });
    const billQuery = useQuery({
        queryKey: queryKeys.orders.bill(orderId),
        queryFn: async () => {
            const res = await api.get(`/orders/${orderId}/bill`);
            return res.data;
        },
    });
    const paymentsQuery = useQuery({
        queryKey: queryKeys.orders.payments(orderId),
        queryFn: async () => {
            const res = await api.get(`/payments/${orderId}`);
            return res.data;
        },
    });
    const invoiceReady = detailQuery.data?.status === "completed" && Boolean(detailQuery.data?.gstInvoiceNumber);
    const invoicePdf = useInvoicePdfActions(orderId, { prefetch: invoiceReady });
    const refundMutation = useMutation({
        mutationFn: async (payload) => {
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
    const submitRefund = async (paymentId, maxRef) => {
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
        let authorizedBy = null;
        try {
            const res = await api.post("/auth/pin-login", {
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
        }
        catch (e) {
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
        return (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) }));
    }
    if (!order || !bill) {
        return _jsx("p", { className: "text-body text-danger", children: "Could not load receipt." });
    }
    const slabRows = bill.gstSlabSummary.filter((r) => Math.abs(r.cgst) > 0.001 ||
        Math.abs(r.sgst) > 0.001 ||
        Math.abs(r.igst) > 0.001 ||
        Math.abs(r.cess) > 0.001);
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { children: [_jsx("p", { className: "text-label text-muted", children: "Invoice" }), _jsxs("p", { className: "text-heading font-semibold text-primary", children: ["#", order.gstInvoiceNumber ?? "—"] })] }), _jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Items" }), _jsx("ul", { className: "mt-2 space-y-2", children: order.items.map((it) => (_jsxs("li", { className: "flex justify-between gap-2 text-body text-primary", children: [_jsxs("span", { children: [it.menuItemName, " \u00D7", it.quantity] }), _jsx("span", { className: "tabular-nums", children: formatCurrency(it.lineTotal) })] }, it.id))) })] }), order.discounts.length > 0 ? (_jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Discounts" }), _jsx("ul", { className: "mt-2 space-y-1", children: order.discounts.map((d) => (_jsxs("li", { className: "flex justify-between text-body text-danger", children: [_jsx("span", { children: d.label }), _jsxs("span", { children: ["\u2212", formatCurrency(d.amount)] })] }, d.id))) })] })) : null, _jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Tax" }), _jsx("ul", { className: "mt-2 space-y-1 text-label text-muted", children: slabRows.map((row) => (_jsxs("li", { className: "flex justify-between", children: [_jsx("span", { children: row.slabLabel }), _jsx("span", { children: row.igst > 0.001
                                        ? `IGST ${formatCurrency(row.igst)}`
                                        : `CGST ${formatCurrency(row.cgst)} · SGST ${formatCurrency(row.sgst)}` })] }, row.slabLabel))) }), _jsxs("p", { className: "mt-2 flex justify-between text-body text-primary", children: [_jsx("span", { children: "Tax total" }), _jsx("span", { children: formatCurrency(bill.taxAmount) })] })] }), _jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Payments" }), _jsx("ul", { className: "mt-2 space-y-3", children: payments
                            .filter((p) => !p.isTip)
                            .map((p) => {
                            const maxR = refundableOnPayment(p);
                            const isRefunded = p.status === "refunded" || maxR <= 0.001;
                            const net = p.amount - (p.changeReturned ?? 0);
                            return (_jsxs("li", { className: "rounded-lg border border-border bg-surface/40 p-3", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2", children: [_jsxs("div", { children: [_jsxs("p", { className: "font-medium capitalize text-primary", children: [p.paymentMode.replace(/_/g, " "), p.customModeName ? ` (${p.customModeName})` : ""] }), _jsxs("p", { className: "text-label text-muted tabular-nums", children: ["Tender ", formatCurrency(p.amount), p.changeReturned > 0 ? ` · Change ${formatCurrency(p.changeReturned)}` : "", " \u00B7 Net", " ", formatCurrency(net)] }), p.refunds?.length ? (_jsxs("p", { className: "text-label text-warning", children: ["Refunded ", formatCurrency(p.refunds.reduce((s, r) => s + r.amount, 0))] })) : null] }), _jsxs("div", { className: "flex items-center gap-2", children: [isRefunded ? _jsx(Badge, { variant: "warning", children: "Refunded" }) : null, canRefund && !p.isTip && (p.status === "completed" || p.status === "paid") && maxR > 0.001 ? (_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => {
                                                            setExpandPid((x) => (x === p.id ? null : p.id));
                                                            setRefundAmt(String(maxR.toFixed(2)));
                                                            setRefundReason("");
                                                            setManagerPin("");
                                                            setPinError(null);
                                                        }, children: "Refund" })) : null] })] }), expandPid === p.id ? (_jsxs("div", { className: "mt-3 space-y-3 border-t border-border pt-3", children: [_jsx(Input, { label: "Refund amount", inputMode: "decimal", value: refundAmt, onChange: (e) => setRefundAmt(e.target.value) }), _jsxs("div", { children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Refund mode" }), _jsx("div", { className: "flex flex-wrap gap-1", children: [
                                                            ["cash", "Cash"],
                                                            ["original_mode", "Original"],
                                                            ["store_credit", "Store credit"],
                                                        ].map(([v, lab]) => (_jsx(Button, { type: "button", size: "sm", variant: refundMode === v ? "primary" : "secondary", onClick: () => setRefundMode(v), children: lab }, v))) })] }), _jsx(Input, { label: "Reason (required)", value: refundReason, onChange: (e) => setRefundReason(e.target.value) }), _jsx(Input, { label: "Manager PIN", type: "password", inputMode: "numeric", maxLength: 4, value: managerPin, onChange: (e) => setManagerPin(e.target.value.replace(/\D/g, "").slice(0, 4)) }), pinError ? _jsx("p", { className: "text-body text-danger", children: pinError }) : null, _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", variant: "destructive", size: "sm", loading: refundMutation.isPending, onClick: () => void submitRefund(p.id, maxR), children: "Process refund" }), _jsx("button", { type: "button", className: "text-body text-muted hover:text-primary", onClick: () => setExpandPid(null), children: "Cancel" })] })] })) : null] }, p.id));
                        }) })] }), invoiceReady ? (_jsxs("section", { className: "border-t border-border pt-4", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Invoice PDF" }), _jsxs("div", { className: "mt-2 flex flex-col gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", className: "w-full sm:w-auto", loading: invoicePdf.isGeneratingClient, disabled: invoicePdf.isDownloadingServer, onClick: () => void invoicePdf.downloadClientPdf().catch((e) => emitToast(getApiErrorMessage(e))), children: "Download invoice" }), _jsx("button", { type: "button", className: "w-full text-left text-label text-muted underline-offset-2 hover:text-accent hover:underline sm:w-auto disabled:opacity-50", disabled: invoicePdf.isGeneratingClient || invoicePdf.isDownloadingServer, onClick: () => void invoicePdf.downloadServerPdf().catch((e) => emitToast(getApiErrorMessage(e))), children: invoicePdf.isDownloadingServer ? "Downloading…" : "Get PDF from server" })] })] })) : null] }));
}
