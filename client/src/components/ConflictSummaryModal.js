import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { format } from "date-fns";
import { useEffect, useState } from "react";
import { ipcBufferClearFailed, ipcBufferRetryFailed, isElectronIpcAvailable, } from "../lib/ipc";
import { useConnectivityStore } from "../stores/connectivity";
import { Button } from "./ui/Button";
import { Modal } from "./ui/Modal";
function conflictPlainLanguage(operationType, message) {
    switch (operationType) {
        case "CREATE_ORDER":
            return "An order could not be created on the server.";
        case "ADD_ITEMS":
            return "Items could not be added — the order may already be closed.";
        case "UPDATE_STATUS":
            return "Order status could not be updated — the order may have changed.";
        case "RECORD_PAYMENT":
            return "A payment could not be recorded — the order may already be paid.";
        default:
            return message || "An operation could not be synced.";
    }
}
export function ConflictSummaryModal() {
    const status = useConnectivityStore((s) => s.status);
    const conflicts = useConnectivityStore((s) => s.conflicts);
    const clearConflicts = useConnectivityStore((s) => s.clearConflicts);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (!isElectronIpcAvailable())
            return;
        if (conflicts.length === 0)
            return;
        if (status !== "online" && status !== "synced")
            return;
        setOpen(true);
    }, [status, conflicts.length]);
    useEffect(() => {
        if (conflicts.length === 0)
            setOpen(false);
    }, [conflicts.length]);
    if (!isElectronIpcAvailable())
        return null;
    return (_jsx(Modal, { open: open, dismissible: false, title: "Some operations could not be synced.", className: "max-w-lg", footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: async () => {
                        await ipcBufferClearFailed();
                        clearConflicts();
                        setOpen(false);
                    }, children: "Dismiss all" }), _jsx(Button, { type: "button", onClick: async () => {
                        await ipcBufferRetryFailed();
                        clearConflicts();
                        setOpen(false);
                    }, children: "Retry failed" })] }), onClose: () => setOpen(false), children: _jsx("ul", { className: "max-h-[50vh] space-y-3 overflow-y-auto", children: conflicts.map((c, i) => (_jsxs("li", { className: "rounded-lg border border-border bg-surface/80 px-3 py-2", children: [_jsx("p", { className: "text-body text-primary", children: conflictPlainLanguage(c.operationType, c.message) }), _jsxs("p", { className: "mt-1 text-label text-muted", children: ["Queued ", format(c.queuedAt, "PPp")] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", className: "mt-2", onClick: () => {
                            useConnectivityStore.setState((s) => ({
                                conflicts: s.conflicts.filter((_, idx) => idx !== i),
                            }));
                        }, children: "Dismiss" })] }, `${c.operationType}-${c.queuedAt}-${i}`))) }) }));
}
