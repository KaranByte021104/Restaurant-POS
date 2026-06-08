import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { TABLE_STATUS_STYLES, TABLE_TILE_TRANSITION } from "../../constants/tableStatus";
export function TransferTableModal({ open, onClose, outletId, sourceTable, candidates, onSuccess }) {
    const queryClient = useQueryClient();
    const [targetId, setTargetId] = useState(null);
    const [error, setError] = useState(null);
    const mutation = useMutation({
        mutationFn: async () => {
            if (!targetId)
                throw new Error("Select a table");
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
    return (_jsxs(Modal, { open: open, title: "Transfer table", onClose: () => {
            if (!mutation.isPending)
                onClose();
        }, dismissible: !mutation.isPending, footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", disabled: mutation.isPending, onClick: onClose, children: "Cancel" }), _jsx(Button, { type: "button", loading: mutation.isPending, disabled: !targetId, onClick: () => mutation.mutate(), children: "Confirm transfer" })] }), children: [_jsxs("p", { className: "text-body text-muted", children: ["Move the active order from ", _jsx("span", { className: "font-medium text-primary", children: sourceTable.tableName }), " to:"] }), error ? _jsx("p", { className: "mt-2 text-body text-danger", children: error }) : null, _jsx("div", { className: "mt-4 grid max-h-64 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3", children: candidates.map((t) => {
                    const sel = targetId === t.id;
                    const st = TABLE_STATUS_STYLES[t.status];
                    return (_jsxs("button", { type: "button", onClick: () => {
                            setTargetId(t.id);
                            setError(null);
                        }, className: `rounded-xl border-2 px-3 py-3 text-left text-body transition-colors ${TABLE_TILE_TRANSITION} ${sel ? "border-accent ring-2 ring-accent/30" : "border-border"} ${st.tile}`, children: [_jsx("span", { className: "font-medium", children: t.tableName }), _jsxs("span", { className: "mt-1 block text-label text-muted", children: [t.capacity, " seats"] })] }, t.id));
                }) }), candidates.length === 0 ? _jsx("p", { className: "mt-2 text-body text-muted", children: "No available tables right now." }) : null] }));
}
