import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
function contextLabel(row) {
    if (row.serviceMode === "dine_in")
        return row.tableName ?? "Table";
    if (row.serviceMode === "takeaway")
        return "Takeaway";
    return "Delivery";
}
export function MergeOrdersModal({ open, onClose, outletId, currentOrderId, serviceMode, sourceContextLabel, sourceInvoiceNumber, onSuccessNavigate, }) {
    const queryClient = useQueryClient();
    const [step, setStep] = useState("pick");
    const [targetId, setTargetId] = useState(null);
    const activeQuery = useQuery({
        queryKey: queryKeys.orders.active(outletId),
        queryFn: async () => {
            const res = await api.get("/orders/active");
            return res.data;
        },
        enabled: open && Boolean(outletId),
    });
    const others = useMemo(() => {
        return (activeQuery.data ?? []).filter((o) => o.id !== currentOrderId);
    }, [activeQuery.data, currentOrderId]);
    const target = others.find((o) => o.id === targetId) ?? null;
    const mergeMutation = useMutation({
        mutationFn: async () => {
            if (!targetId)
                throw new Error("No target");
            await api.post("/orders/merge", { sourceOrderId: currentOrderId, targetOrderId: targetId });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(currentOrderId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(targetId) });
            const tid = targetId;
            setStep("pick");
            setTargetId(null);
            onClose();
            onSuccessNavigate(tid);
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    if (!open)
        return null;
    return (_jsx(Modal, { open: true, dismissible: true, title: "Merge with another order", onClose: () => {
            if (!mergeMutation.isPending) {
                setStep("pick");
                setTargetId(null);
                onClose();
            }
        }, footer: step === "pick" ? (_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Close" })) : (_jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", disabled: mergeMutation.isPending, onClick: () => setStep("pick"), children: "Back" }), _jsx(Button, { type: "button", loading: mergeMutation.isPending, onClick: () => mergeMutation.mutate(), children: "Confirm merge" })] })), children: activeQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading orders\u2026" })) : step === "pick" ? (_jsx("ul", { className: "max-h-72 space-y-2 overflow-y-auto", children: others.map((o) => {
                const sameMode = o.serviceMode === serviceMode;
                return (_jsx("li", { children: _jsxs("button", { type: "button", disabled: !sameMode, title: sameMode ? undefined : "Only orders with the same service mode can be merged.", className: cn("flex w-full flex-col rounded-lg border border-border px-3 py-2 text-left text-body transition-colors", sameMode ? "hover:bg-surface" : "cursor-not-allowed opacity-50"), onClick: () => {
                            if (!sameMode)
                                return;
                            setTargetId(o.id);
                            setStep("confirm");
                        }, children: [_jsxs("span", { className: "font-medium text-primary", children: ["#", o.invoiceNumber, " \u00B7 ", contextLabel(o)] }), _jsxs("span", { className: "text-label text-muted", children: [o.itemCount, " items \u00B7 ", o.totalAmount.toFixed(2)] })] }) }, o.id));
            }) })) : target ? (_jsxs("p", { className: "text-body text-primary", children: ["Merge ", _jsx("span", { className: "font-semibold", children: sourceContextLabel }), " (invoice #", sourceInvoiceNumber, ") into", " ", _jsx("span", { className: "font-semibold", children: contextLabel(target) }), " (invoice #", target.invoiceNumber, ")? All items from ", sourceContextLabel, " will move to ", contextLabel(target), " and ", sourceContextLabel, " will be released."] })) : null }));
}
