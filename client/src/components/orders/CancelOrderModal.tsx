import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

function isManagerRole(role: string) {
  return role === "manager" || role === "owner";
}

type Props = {
  open: boolean;
  onClose: () => void;
  orderId: string;
  status: string;
  onAfterCancel: () => void;
};

export function CancelOrderModal({ open, onClose, orderId, status, onAfterCancel }: Props) {
  const queryClient = useQueryClient();
  const outletId = useEffectiveOutletId();
  const [reason, setReason] = useState("");
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const needsManager = status !== "created";

  const cancelMutation = useMutation({
    mutationFn: async (body: { reason: string; authorizedBy?: string | null }) => {
      await api.post(`/orders/${orderId}/cancel`, body);
    },
    onSuccess: () => {
      if (outletId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
      setReason("");
      setPin("");
      setPinError(null);
      onClose();
      onAfterCancel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const handleConfirm = async () => {
    const r = reason.trim();
    if (!r) {
      emitToast("Please enter a cancellation reason.", "info");
      return;
    }
    if (!needsManager) {
      cancelMutation.mutate({ reason: r });
      return;
    }
    if (pin.length !== 4) {
      emitToast("Enter the manager PIN (4 digits).", "info");
      return;
    }
    if (!outletId) return;
    setPinError(null);
    try {
      const res = await api.post<{ user: Record<string, unknown> }>("/auth/pin-login", {
        outlet_id: outletId,
        pin,
      });
      const role = String(res.data.user?.role ?? "");
      if (!isManagerRole(role)) {
        setPinError("This PIN does not belong to a manager.");
        return;
      }
      const staffId = res.data.user?.staff_id;
      const authorizedBy = typeof staffId === "string" ? staffId : staffId != null ? String(staffId) : null;
      if (!authorizedBy) {
        setPinError("Could not resolve staff from PIN.");
        return;
      }
      cancelMutation.mutate({ reason: r, authorizedBy });
    } catch (e) {
      setPinError(getApiErrorMessage(e));
    }
  };

  if (!open) return null;

  return (
    <Modal
      open
      dismissible
      title="Cancel order"
      onClose={() => {
        if (!cancelMutation.isPending) {
          setReason("");
          setPin("");
          setPinError(null);
          onClose();
        }
      }}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={cancelMutation.isPending}
            onClick={() => {
              setReason("");
              setPin("");
              setPinError(null);
              onClose();
            }}
          >
            Back
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={cancelMutation.isPending}
            onClick={() => void handleConfirm()}
          >
            Confirm cancel
          </Button>
        </>
      }
    >
      <p className="mb-3 text-body text-muted">Why are you cancelling this order?</p>
      <Input
        label="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Required"
      />
      {needsManager ? (
        <div className="mt-4 rounded-lg border border-border bg-surface/80 p-3">
          <p className="text-body text-primary">Manager authorisation</p>
          <p className="mt-1 text-label text-muted">
            This order has already been sent to the kitchen. A manager must authorise cancellation.
          </p>
          <Input
            className="mt-3"
            label="Manager PIN"
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
          />
          {pinError ? <p className="mt-2 text-body text-danger">{pinError}</p> : null}
        </div>
      ) : null}
    </Modal>
  );
}
