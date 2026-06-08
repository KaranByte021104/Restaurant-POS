import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import type { ActiveOrderRow, OrderServiceMode } from "../../types/orders";

function contextLabel(row: Pick<ActiveOrderRow, "serviceMode" | "tableName">) {
  if (row.serviceMode === "dine_in") return row.tableName ?? "Table";
  if (row.serviceMode === "takeaway") return "Takeaway";
  return "Delivery";
}

type Props = {
  open: boolean;
  onClose: () => void;
  outletId: string;
  currentOrderId: string;
  serviceMode: OrderServiceMode;
  sourceContextLabel: string;
  sourceInvoiceNumber: number;
  onSuccessNavigate: (targetOrderId: string) => void;
};

export function MergeOrdersModal({
  open,
  onClose,
  outletId,
  currentOrderId,
  serviceMode,
  sourceContextLabel,
  sourceInvoiceNumber,
  onSuccessNavigate,
}: Props) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"pick" | "confirm">("pick");
  const [targetId, setTargetId] = useState<string | null>(null);

  const activeQuery = useQuery({
    queryKey: queryKeys.orders.active(outletId),
    queryFn: async () => {
      const res = await api.get<ActiveOrderRow[]>("/orders/active");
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
      if (!targetId) throw new Error("No target");
      await api.post("/orders/merge", { sourceOrderId: currentOrderId, targetOrderId: targetId });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(currentOrderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(targetId!) });
      const tid = targetId!;
      setStep("pick");
      setTargetId(null);
      onClose();
      onSuccessNavigate(tid);
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  if (!open) return null;

  return (
    <Modal
      open
      dismissible
      title="Merge with another order"
      onClose={() => {
        if (!mergeMutation.isPending) {
          setStep("pick");
          setTargetId(null);
          onClose();
        }
      }}
      footer={
        step === "pick" ? (
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={mergeMutation.isPending}
              onClick={() => setStep("pick")}
            >
              Back
            </Button>
            <Button type="button" loading={mergeMutation.isPending} onClick={() => mergeMutation.mutate()}>
              Confirm merge
            </Button>
          </>
        )
      }
    >
      {activeQuery.isLoading ? (
        <p className="text-body text-muted">Loading orders…</p>
      ) : step === "pick" ? (
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {others.map((o) => {
            const sameMode = o.serviceMode === serviceMode;
            return (
              <li key={o.id}>
                <button
                  type="button"
                  disabled={!sameMode}
                  title={
                    sameMode ? undefined : "Only orders with the same service mode can be merged."
                  }
                  className={cn(
                    "flex w-full flex-col rounded-lg border border-border px-3 py-2 text-left text-body transition-colors",
                    sameMode ? "hover:bg-surface" : "cursor-not-allowed opacity-50",
                  )}
                  onClick={() => {
                    if (!sameMode) return;
                    setTargetId(o.id);
                    setStep("confirm");
                  }}
                >
                  <span className="font-medium text-primary">
                    #{o.invoiceNumber} · {contextLabel(o)}
                  </span>
                  <span className="text-label text-muted">
                    {o.itemCount} items · {o.totalAmount.toFixed(2)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : target ? (
        <p className="text-body text-primary">
          Merge <span className="font-semibold">{sourceContextLabel}</span> (invoice #{sourceInvoiceNumber}) into{" "}
          <span className="font-semibold">{contextLabel(target)}</span> (invoice #{target.invoiceNumber})? All items
          from {sourceContextLabel} will move to {contextLabel(target)} and {sourceContextLabel} will be released.
        </p>
      ) : null}
    </Modal>
  );
}
