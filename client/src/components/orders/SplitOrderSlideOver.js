import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Button } from "../ui/Button";
import { SlideOver } from "../ui/SlideOver";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast, emitToastWithAction } from "../../lib/toastBus";
/** Matches server: any active line except KDS-cancelled can be split (pending, preparing, ready, served). */
function lineEligible(it) {
    return it.kdsStatus !== "cancelled";
}
export function SplitOrderSlideOver({ open, onClose, outletId, orderId, orderDetail, onViewNewOrder, }) {
    const queryClient = useQueryClient();
    const eligible = useMemo(() => orderDetail.items.filter(lineEligible), [orderDetail.items]);
    const [qty, setQty] = useState({});
    useEffect(() => {
        if (open)
            setQty({});
    }, [open]);
    const splitMutation = useMutation({
        mutationFn: async (splitItems) => {
            const res = await api.post("/orders/split", {
                sourceOrderId: orderId,
                splitItems,
            });
            return res.data;
        },
        onSuccess: (data) => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
            const newId = data.newOrder.id;
            emitToastWithAction(`New order created — #${data.newOrder.invoiceNumber}`, "View", () => onViewNewOrder(newId));
            setQty({});
            onClose();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const preview = useMemo(() => {
        let sourceSub = 0;
        let newSub = 0;
        for (const it of orderDetail.items) {
            const take = qty[it.id] ?? 0;
            const rest = it.quantity - take;
            const unit = it.lineTotal / it.quantity;
            if (rest > 0)
                sourceSub += unit * rest;
            if (take > 0)
                newSub += unit * take;
        }
        return { sourceSub, newSub };
    }, [orderDetail.items, qty]);
    const totalMoving = useMemo(() => {
        return Object.values(qty).reduce((s, n) => s + n, 0);
    }, [qty]);
    const wouldEmptySource = useMemo(() => {
        return orderDetail.items.every((it) => {
            const take = qty[it.id] ?? 0;
            return it.quantity - take <= 0;
        });
    }, [orderDetail.items, qty]);
    const canSubmit = totalMoving > 0 && !wouldEmptySource && eligible.some((it) => (qty[it.id] ?? 0) > 0);
    const setLineQty = (itemId, value, max) => {
        const v = Math.max(0, Math.min(max, value));
        setQty((prev) => ({ ...prev, [itemId]: v }));
    };
    return (_jsx(SlideOver, { isOpen: open, onClose: onClose, title: "Split order", children: eligible.length === 0 ? (_jsx("p", { className: "text-body text-muted", children: "There are no lines that can be split. Cancelled kitchen lines cannot be moved to a new order." })) : (_jsxs(_Fragment, { children: [_jsx("ul", { className: "space-y-3", children: eligible.map((it) => {
                        const q = qty[it.id] ?? 0;
                        return (_jsx("li", { className: "rounded-lg border border-border px-3 py-2", children: _jsxs("label", { className: "flex cursor-pointer gap-3", children: [_jsx("input", { type: "checkbox", className: "mt-1", checked: q > 0, onChange: (e) => {
                                            if (e.target.checked)
                                                setLineQty(it.id, it.quantity, it.quantity);
                                            else
                                                setLineQty(it.id, 0, it.quantity);
                                        } }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "font-medium text-primary", children: it.menuItemName }), _jsxs("p", { className: "text-label text-muted", children: ["Qty on order: ", it.quantity, _jsxs("span", { className: "ml-2 capitalize", children: ["\u00B7 ", it.kdsStatus.replace(/_/g, " ")] })] }), _jsxs("div", { className: "mt-2 flex items-center gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", disabled: q <= 0, onClick: () => setLineQty(it.id, q - 1, it.quantity), children: "\u2212" }), _jsx("span", { className: "w-8 text-center text-body", children: q }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", disabled: q >= it.quantity, onClick: () => setLineQty(it.id, q + 1, it.quantity), children: "+" })] })] })] }) }, it.id));
                    }) }), wouldEmptySource && totalMoving > 0 ? (_jsx("p", { className: "mt-4 text-body text-danger", children: "You cannot split all items \u2014 cancel the order instead." })) : null, _jsxs("div", { className: "mt-6 grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface/80 p-3", children: [_jsxs("div", { children: [_jsx("p", { className: "text-label font-semibold text-muted", children: "This order" }), _jsx("p", { className: "text-heading font-semibold text-primary", children: preview.sourceSub.toFixed(2) })] }), _jsxs("div", { children: [_jsx("p", { className: "text-label font-semibold text-muted", children: "New order" }), _jsx("p", { className: "text-heading font-semibold text-primary", children: preview.newSub.toFixed(2) })] })] }), _jsxs("div", { className: "mt-4 flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancel" }), _jsx(Button, { type: "button", disabled: !canSubmit, loading: splitMutation.isPending, onClick: () => {
                                const splitItems = eligible
                                    .map((it) => ({ orderItemId: it.id, quantity: qty[it.id] ?? 0 }))
                                    .filter((x) => x.quantity > 0);
                                splitMutation.mutate(splitItems);
                            }, children: "Confirm split" })] })] })) }));
}
