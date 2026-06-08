import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Button } from "../ui/Button";
import { SlideOver } from "../ui/SlideOver";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast, emitToastWithAction } from "../../lib/toastBus";
import type { OrderDetailResponse, OrderItemLine } from "../../types/orders";

type SplitOrderResponse = { newOrder: OrderDetailResponse; source: OrderDetailResponse };

type Props = {
  open: boolean;
  onClose: () => void;
  outletId: string;
  orderId: string;
  orderDetail: OrderDetailResponse;
  onViewNewOrder: (newOrderId: string) => void;
};

/** Matches server: any active line except KDS-cancelled can be split (pending, preparing, ready, served). */
function lineEligible(it: OrderItemLine) {
  return it.kdsStatus !== "cancelled";
}

export function SplitOrderSlideOver({
  open,
  onClose,
  outletId,
  orderId,
  orderDetail,
  onViewNewOrder,
}: Props) {
  const queryClient = useQueryClient();
  const eligible = useMemo(() => orderDetail.items.filter(lineEligible), [orderDetail.items]);

  const [qty, setQty] = useState<Record<string, number>>({});

  useEffect(() => {
    if (open) setQty({});
  }, [open]);

  const splitMutation = useMutation({
    mutationFn: async (splitItems: Array<{ orderItemId: string; quantity: number }>) => {
      const res = await api.post<SplitOrderResponse>("/orders/split", {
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
      emitToastWithAction(
        `New order created — #${data.newOrder.invoiceNumber}`,
        "View",
        () => onViewNewOrder(newId),
      );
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
      if (rest > 0) sourceSub += unit * rest;
      if (take > 0) newSub += unit * take;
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

  const canSubmit =
    totalMoving > 0 && !wouldEmptySource && eligible.some((it) => (qty[it.id] ?? 0) > 0);

  const setLineQty = (itemId: string, value: number, max: number) => {
    const v = Math.max(0, Math.min(max, value));
    setQty((prev) => ({ ...prev, [itemId]: v }));
  };

  return (
    <SlideOver isOpen={open} onClose={onClose} title="Split order">
      {eligible.length === 0 ? (
        <p className="text-body text-muted">
          There are no lines that can be split. Cancelled kitchen lines cannot be moved to a new order.
        </p>
      ) : (
        <>
          <ul className="space-y-3">
            {eligible.map((it) => {
              const q = qty[it.id] ?? 0;
              return (
                <li key={it.id} className="rounded-lg border border-border px-3 py-2">
                  <label className="flex cursor-pointer gap-3">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={q > 0}
                      onChange={(e) => {
                        if (e.target.checked) setLineQty(it.id, it.quantity, it.quantity);
                        else setLineQty(it.id, 0, it.quantity);
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-primary">{it.menuItemName}</p>
                      <p className="text-label text-muted">
                        Qty on order: {it.quantity}
                        <span className="ml-2 capitalize">· {it.kdsStatus.replace(/_/g, " ")}</span>
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={q <= 0}
                          onClick={() => setLineQty(it.id, q - 1, it.quantity)}
                        >
                          −
                        </Button>
                        <span className="w-8 text-center text-body">{q}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={q >= it.quantity}
                          onClick={() => setLineQty(it.id, q + 1, it.quantity)}
                        >
                          +
                        </Button>
                      </div>
                    </div>
                  </label>
                </li>
              );
            })}
          </ul>

          {wouldEmptySource && totalMoving > 0 ? (
            <p className="mt-4 text-body text-danger">
              You cannot split all items — cancel the order instead.
            </p>
          ) : null}

          <div className="mt-6 grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface/80 p-3">
            <div>
              <p className="text-label font-semibold text-muted">This order</p>
              <p className="text-heading font-semibold text-primary">{preview.sourceSub.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-label font-semibold text-muted">New order</p>
              <p className="text-heading font-semibold text-primary">{preview.newSub.toFixed(2)}</p>
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!canSubmit}
              loading={splitMutation.isPending}
              onClick={() => {
                const splitItems = eligible
                  .map((it) => ({ orderItemId: it.id, quantity: qty[it.id] ?? 0 }))
                  .filter((x) => x.quantity > 0);
                splitMutation.mutate(splitItems);
              }}
            >
              Confirm split
            </Button>
          </div>
        </>
      )}
    </SlideOver>
  );
}
