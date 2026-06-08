import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { TABLE_STATUS_STYLES, TABLE_TILE_TRANSITION } from "../../constants/tableStatus";
import type { TableRow } from "../../types/tables";

type Props = {
  open: boolean;
  onClose: () => void;
  outletId: string;
  sourceTable: TableRow;
  /** Tables that can receive the transfer */
  candidates: TableRow[];
  onSuccess: () => void;
};

export function TransferTableModal({ open, onClose, outletId, sourceTable, candidates, onSuccess }: Props) {
  const queryClient = useQueryClient();
  const [targetId, setTargetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!targetId) throw new Error("Select a table");
      await api.post(`/tables/${sourceTable.id}/transfer`, { targetTableId: targetId });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      setTargetId(null);
      setError(null);
      onSuccess();
      onClose();
    },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  return (
    <Modal
      open={open}
      title="Transfer table"
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      dismissible={!mutation.isPending}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" loading={mutation.isPending} disabled={!targetId} onClick={() => mutation.mutate()}>
            Confirm transfer
          </Button>
        </>
      }
    >
      <p className="text-body text-muted">
        Move the active order from <span className="font-medium text-primary">{sourceTable.tableName}</span> to:
      </p>
      {error ? <p className="mt-2 text-body text-danger">{error}</p> : null}
      <div className="mt-4 grid max-h-64 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
        {candidates.map((t) => {
          const sel = targetId === t.id;
          const st = TABLE_STATUS_STYLES[t.status];
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTargetId(t.id);
                setError(null);
              }}
              className={`rounded-xl border-2 px-3 py-3 text-left text-body transition-colors ${TABLE_TILE_TRANSITION} ${
                sel ? "border-accent ring-2 ring-accent/30" : "border-border"
              } ${st.tile}`}
            >
              <span className="font-medium">{t.tableName}</span>
              <span className="mt-1 block text-label text-muted">{t.capacity} seats</span>
            </button>
          );
        })}
      </div>
      {candidates.length === 0 ? <p className="mt-2 text-body text-muted">No available tables right now.</p> : null}
    </Modal>
  );
}
