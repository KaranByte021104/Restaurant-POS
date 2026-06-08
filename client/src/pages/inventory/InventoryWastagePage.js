import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Flame } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import { z } from "zod";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { inventoryMovementLabel } from "../../lib/inventoryLabels";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const wastageLogSchema = z.object({
    inventoryItemId: z.string().uuid("Select an item"),
    quantity: z.coerce.number().positive(),
    reason: z.string().min(1, "Reason is required").max(2000),
});
const COLS = "minmax(140px,1fr) minmax(120px,1.1fr) minmax(100px,0.9fr) 88px minmax(100px,1fr) minmax(120px,1.2fr) minmax(100px,1fr)";
export function InventoryWastagePage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const location = useLocation();
    const itemsQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.items(outletId) : ["inventory", "items", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/items");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const movementsQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.movements(outletId, "wastage-only") : ["inventory", "movements", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/movements", {
                params: {
                    page: 1,
                    pageSize: 50,
                    movementTypes: "wastage",
                },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const form = useForm({
        resolver: zodResolver(wastageLogSchema),
        defaultValues: { inventoryItemId: "", quantity: 1, reason: "" },
        resetOptions: { keepDirty: false, keepValues: false },
    });
    useEffect(() => {
        const pre = location.state?.wastagePrefill;
        if (!pre?.inventoryItemId)
            return;
        form.reset({
            inventoryItemId: pre.inventoryItemId,
            quantity: pre.quantity,
            reason: "Expired stock (from expiry report)",
        });
        window.history.replaceState({}, document.title);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot prefill from navigation state
    }, [location.state]);
    const logMutation = useMutation({
        mutationFn: async (body) => {
            await api.post("/inventory/wastage", {
                inventoryItemId: body.inventoryItemId,
                quantity: body.quantity,
                reason: body.reason.trim(),
            });
        },
        onSuccess: (_, v) => {
            if (outletId) {
                void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
                void queryClient.invalidateQueries({
                    predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "movements" && q.queryKey[2] === outletId,
                });
            }
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.itemDetail(v.inventoryItemId) });
            const item = (itemsQuery.data ?? []).find((x) => x.id === v.inventoryItemId);
            emitToast(`Wastage logged — ${item?.name ?? "Item"}`, "info");
            form.reset({ inventoryItemId: "", quantity: 1, reason: "" });
        },
    });
    const data = movementsQuery.data;
    const exportCsv = () => {
        const rows = data?.items ?? [];
        const header = ["Date/time", "Item", "Type", "Quantity", "Staff", "Reference", "Notes"];
        const csvRows = rows.map((m) => [
            JSON.stringify(format(parseISO(m.recordedAt), "yyyy-MM-dd HH:mm:ss")),
            JSON.stringify(m.itemName),
            JSON.stringify(m.movementLabel ?? inventoryMovementLabel(m.movementType)),
            m.quantity,
            JSON.stringify(m.staffName ?? ""),
            JSON.stringify(m.referenceId?.slice(0, 8) ?? ""),
            JSON.stringify(m.notes ?? ""),
        ].join(","));
        const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
        downloadFile(blob, `inventory-wastage-${new Date().toISOString().slice(0, 10)}.csv`);
    };
    return (_jsxs("div", { className: "space-y-8", children: [_jsxs("section", { className: "rounded-xl border border-border bg-card p-4", children: [_jsx("h2", { className: "mb-3 text-body font-semibold text-primary", children: "Log wastage" }), _jsxs("form", { className: "flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end", onSubmit: form.handleSubmit((v) => logMutation.mutate(v)), children: [_jsxs("label", { className: "flex min-w-[12rem] flex-1 flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Item" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-surface px-3 text-body", ...form.register("inventoryItemId"), children: [_jsx("option", { value: "", children: "Select\u2026" }), (itemsQuery.data ?? []).map((it) => (_jsx("option", { value: it.id, children: it.name }, it.id)))] }), form.formState.errors.inventoryItemId ? (_jsx("span", { className: "text-body text-danger", children: form.formState.errors.inventoryItemId.message })) : null] }), _jsx(Input, { className: "md:w-28", label: "Quantity", type: "number", min: 0, step: "0.001", ...form.register("quantity"), error: form.formState.errors.quantity?.message }), _jsxs("label", { className: "flex min-w-[12rem] flex-[2] flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Reason" }), _jsx("textarea", { className: "min-h-[2.75rem] w-full rounded-lg border border-border bg-surface px-3 py-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-accent", ...form.register("reason") }), form.formState.errors.reason ? (_jsx("span", { className: "text-body text-danger", children: form.formState.errors.reason.message })) : null] }), _jsx(Button, { type: "submit", loading: logMutation.isPending, children: "Log" })] }), logMutation.isError ? (_jsx("p", { className: "mt-2 text-body text-danger", children: getApiErrorMessage(logMutation.error) })) : null] }), _jsxs("section", { children: [_jsxs("div", { className: "mb-3 flex items-center justify-between gap-2", children: [_jsx("h2", { className: "text-body font-semibold text-primary", children: "Recent wastage" }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: exportCsv, children: "Export CSV" })] }), movementsQuery.isLoading ? (_jsx(Spinner, {})) : movementsQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(movementsQuery.error) })) : (_jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Date / time" }), _jsx(TableCell, { children: "Item" }), _jsx(TableCell, { children: "Type" }), _jsx(TableCell, { className: "text-right", children: "Qty" }), _jsx(TableCell, { children: "Staff" }), _jsx(TableCell, { children: "Reference" }), _jsx(TableCell, { children: "Notes" })] }), (data?.items?.length ?? 0) === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { className: "py-8 text-center text-muted", style: { gridColumn: "1 / -1" }, children: "No wastage movements yet." }) })) : (data.items.map((m) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "text-muted", children: format(parseISO(m.recordedAt), "dd MMM yyyy HH:mm") }), _jsx(TableCell, { children: m.itemName }), _jsx(TableCell, { children: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(Flame, { className: "h-4 w-4 text-warning", strokeWidth: 1.75, "aria-hidden": true }), m.movementLabel ?? inventoryMovementLabel(m.movementType)] }) }), _jsx(TableCell, { className: "text-right font-medium text-danger tabular-nums", children: m.quantity }), _jsx(TableCell, { className: "text-muted", children: m.staffName ?? "—" }), _jsx(TableCell, { className: "text-muted", children: m.referenceId?.slice(0, 8) ?? "—" }), _jsx(TableCell, { className: "max-w-[14rem] truncate text-muted", title: m.notes ?? "", children: m.notes ?? "—" })] }, m.id))))] }))] })] }));
}
