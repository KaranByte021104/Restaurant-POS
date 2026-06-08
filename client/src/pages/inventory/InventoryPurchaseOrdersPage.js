import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { useLocation } from "react-router-dom";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DatePicker } from "../../components/ui/DatePicker";
import { DateRangePicker } from "../../components/ui/DateRangePicker";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(100px,1fr) minmax(120px,1.2fr) minmax(100px,1fr) minmax(110px,1fr) minmax(88px,0.9fr) 72px minmax(100px,1fr)";
const STATUS_PILLS = [
    { value: "", label: "All" },
    { value: "draft", label: "Draft" },
    { value: "sent", label: "Sent" },
    { value: "partially_received", label: "Partially received" },
    { value: "received", label: "Received" },
    { value: "cancelled", label: "Cancelled" },
    { value: "closed_with_variance", label: "Closed w/ variance" },
];
function poBadgeVariant(status) {
    if (status === "draft")
        return "neutral";
    if (status === "sent")
        return "neutral";
    if (status === "partially_received")
        return "warning";
    if (status === "received")
        return "success";
    if (status === "cancelled")
        return "neutral";
    if (status === "closed_with_variance")
        return "warning";
    return "neutral";
}
function poBadgeClass(status) {
    if (status === "sent")
        return "!bg-sky-500/15 !text-sky-800 dark:!text-sky-200 border border-sky-500/30";
    return "";
}
const lineSchema = z.object({
    inventoryItemId: z.string().uuid("Select an item"),
    quantityOrdered: z.coerce.number().positive(),
    unitCost: z.coerce.number().positive(),
});
const createPoSchema = z.object({
    supplierId: z.string().uuid("Select a supplier"),
    expectedDeliveryDate: z.date().nullable().optional(),
    notes: z.string().optional(),
    lineItems: z.array(lineSchema).min(1, "Add at least one line"),
});
const patchDraftSchema = createPoSchema.omit({ supplierId: true });
function filtersKey(parts) {
    return JSON.stringify(parts);
}
export function InventoryPurchaseOrdersPage() {
    const merchantId = useAuthStore((s) => s.user?.merchant_id);
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const location = useLocation();
    const [statusFilter, setStatusFilter] = useState("");
    const [supplierFilter, setSupplierFilter] = useState("");
    const [createdRange, setCreatedRange] = useState({ from: null, to: null });
    const [expectedRange, setExpectedRange] = useState({ from: null, to: null });
    const [page, setPage] = useState(1);
    const [createOpen, setCreateOpen] = useState(false);
    const [detailId, setDetailId] = useState(null);
    const [editDraftOpen, setEditDraftOpen] = useState(false);
    const [cancelPo, setCancelPo] = useState(null);
    const [cancelReason, setCancelReason] = useState("");
    const [receiptPo, setReceiptPo] = useState(null);
    useEffect(() => {
        const id = location.state?.openPoId;
        if (id) {
            setDetailId(id);
            window.history.replaceState({}, document.title);
        }
    }, [location.state]);
    const fk = useMemo(() => filtersKey({
        status: statusFilter || undefined,
        supplierId: supplierFilter || undefined,
        dateFrom: createdRange.from ? startOfDay(createdRange.from).toISOString() : undefined,
        dateTo: createdRange.to ? endOfDay(createdRange.to).toISOString() : undefined,
        expectedDateFrom: expectedRange.from ? startOfDay(expectedRange.from).toISOString() : undefined,
        expectedDateTo: expectedRange.to ? endOfDay(expectedRange.to).toISOString() : undefined,
        page,
    }), [statusFilter, supplierFilter, createdRange.from, createdRange.to, expectedRange.from, expectedRange.to, page]);
    const listQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.purchaseOrders(outletId, fk) : ["inventory", "po", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/purchase-orders", {
                params: {
                    page,
                    pageSize: 20,
                    ...(statusFilter ? { status: statusFilter } : {}),
                    ...(supplierFilter ? { supplierId: supplierFilter } : {}),
                    ...(createdRange.from ? { dateFrom: startOfDay(createdRange.from).toISOString() } : {}),
                    ...(createdRange.to ? { dateTo: endOfDay(createdRange.to).toISOString() } : {}),
                    ...(expectedRange.from ? { expectedDateFrom: startOfDay(expectedRange.from).toISOString() } : {}),
                    ...(expectedRange.to ? { expectedDateTo: endOfDay(expectedRange.to).toISOString() } : {}),
                },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const suppliersQuery = useQuery({
        queryKey: merchantId ? queryKeys.inventory.suppliers(merchantId, "") : ["inventory", "suppliers", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/suppliers");
            return res.data;
        },
        enabled: Boolean(merchantId),
    });
    const itemsQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.items(outletId) : ["inventory", "items", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/items");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const detailQuery = useQuery({
        queryKey: detailId ? queryKeys.inventory.purchaseOrderDetail(detailId) : ["inventory", "poDetail", "none"],
        queryFn: async () => {
            const res = await api.get(`/inventory/purchase-orders/${detailId}`);
            return res.data;
        },
        enabled: Boolean(detailId),
    });
    const createForm = useForm({
        resolver: zodResolver(createPoSchema),
        defaultValues: {
            supplierId: "",
            expectedDeliveryDate: null,
            notes: "",
            lineItems: [{ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 }],
        },
    });
    const { fields, append, remove } = useFieldArray({ control: createForm.control, name: "lineItems" });
    const createMutation = useMutation({
        mutationFn: async (v) => {
            const res = await api.post("/inventory/purchase-orders", {
                supplierId: v.supplierId,
                expectedDeliveryDate: v.expectedDeliveryDate ? v.expectedDeliveryDate.toISOString() : null,
                notes: v.notes?.trim() || null,
                lineItems: v.lineItems.map((l) => ({
                    inventoryItemId: l.inventoryItemId,
                    quantityOrdered: l.quantityOrdered,
                    unitCost: l.unitCost,
                })),
            });
            return res.data;
        },
        onSuccess: (data) => {
            if (outletId) {
                void queryClient.invalidateQueries({
                    predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
                });
            }
            emitToast(`Created ${data.poNumber}`, "info");
            setCreateOpen(false);
            createForm.reset({
                supplierId: "",
                expectedDeliveryDate: null,
                notes: "",
                lineItems: [{ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 }],
            });
            setDetailId(data.id);
        },
    });
    const sendMutation = useMutation({
        mutationFn: async (id) => {
            await api.patch(`/inventory/purchase-orders/${id}/send`);
        },
        onSuccess: (_, id) => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(id) });
            if (outletId) {
                void queryClient.invalidateQueries({
                    predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
                });
            }
            emitToast("PO sent to supplier", "info");
        },
    });
    const cancelMutation = useMutation({
        mutationFn: async ({ id, reason }) => {
            await api.patch(`/inventory/purchase-orders/${id}/cancel`, { reason });
        },
        onSuccess: (_, { id }) => {
            if (outletId) {
                void queryClient.invalidateQueries({
                    predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
                });
            }
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(id) });
            emitToast("Purchase order cancelled", "info");
            setCancelPo(null);
            setCancelReason("");
            setDetailId(null);
        },
    });
    const lineTotals = useWatch({ control: createForm.control, name: "lineItems" });
    const liveTotal = useMemo(() => {
        return (lineTotals ?? []).reduce((s, l) => s + (l.quantityOrdered || 0) * (l.unitCost || 0), 0);
    }, [lineTotals]);
    const po = detailQuery.data;
    const exportCsv = () => {
        const rows = listQuery.data?.items ?? [];
        const header = ["PO number", "Supplier", "Status", "Expected delivery", "Total", "Items", "Created"];
        const csvRows = rows.map((r) => [
            JSON.stringify(r.poNumber),
            JSON.stringify(r.supplierName),
            JSON.stringify(r.statusBadge.label),
            JSON.stringify(r.expectedDeliveryDate ? format(parseISO(r.expectedDeliveryDate), "yyyy-MM-dd") : ""),
            r.totalAmount,
            r.itemCount,
            JSON.stringify(format(parseISO(r.createdAt), "yyyy-MM-dd")),
        ].join(","));
        const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
        downloadFile(blob, `inventory-purchase-orders-${new Date().toISOString().slice(0, 10)}.csv`);
    };
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsxs("div", { className: "flex min-w-0 flex-1 flex-wrap items-center gap-2", children: [_jsx("div", { className: "flex max-w-full gap-1 overflow-x-auto pb-1", children: STATUS_PILLS.map((p) => (_jsx("button", { type: "button", onClick: () => {
                                        setStatusFilter(p.value);
                                        setPage(1);
                                    }, className: cn("shrink-0 rounded-full px-3 py-1.5 text-body transition-colors", statusFilter === p.value ? "bg-accent/15 font-medium text-accent" : "bg-surface text-muted"), children: p.label }, p.value || "all"))) }), _jsxs("select", { className: "h-9 max-w-[12rem] shrink-0 rounded-lg border border-border bg-surface px-2 text-body", value: supplierFilter, onChange: (e) => {
                                    setSupplierFilter(e.target.value);
                                    setPage(1);
                                }, children: [_jsx("option", { value: "", children: "All suppliers" }), (suppliersQuery.data ?? []).map((s) => (_jsx("option", { value: s.id, children: s.name }, s.id)))] }), _jsxs("div", { className: "flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1", children: [_jsx("span", { className: "text-label text-muted", children: "Created date" }), _jsx(DateRangePicker, { value: createdRange, onChange: (v) => { setCreatedRange(v); setPage(1); } })] }), _jsxs("div", { className: "flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1", children: [_jsx("span", { className: "text-label text-muted", children: "Expected delivery date" }), _jsx(DateRangePicker, { value: expectedRange, onChange: (v) => { setExpectedRange(v); setPage(1); } })] })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: exportCsv, children: "Export CSV" }), _jsxs(Button, { type: "button", className: "gap-2 shrink-0", onClick: () => setCreateOpen(true), children: [_jsx(Plus, { className: "h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }), "Create PO"] })] })] }), listQuery.isLoading ? (_jsx(Spinner, {})) : listQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(listQuery.error) })) : (_jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "PO number" }), _jsx(TableCell, { children: "Supplier" }), _jsx(TableCell, { children: "Status" }), _jsx(TableCell, { children: "Expected delivery" }), _jsx(TableCell, { className: "text-right", children: "Total" }), _jsx(TableCell, { className: "text-right", children: "Items" }), _jsx(TableCell, { children: "Created" })] }), (listQuery.data?.items?.length ?? 0) === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { className: "py-8 text-center text-muted", style: { gridColumn: "1 / -1" }, children: "No purchase orders." }) })) : (listQuery.data.items.map((row) => (_jsxs(TableRow, { className: "cursor-pointer hover:bg-surface/50", onClick: () => setDetailId(row.id), children: [_jsx(TableCell, { className: "font-medium text-primary", children: row.poNumber }), _jsx(TableCell, { children: row.supplierName }), _jsx(TableCell, { children: _jsx(Badge, { variant: poBadgeVariant(row.statusBadge.status), className: poBadgeClass(row.statusBadge.status), children: row.statusBadge.label }) }), _jsx(TableCell, { className: "text-muted", children: row.expectedDeliveryDate ? format(parseISO(row.expectedDeliveryDate), "dd MMM yyyy") : "—" }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(row.totalAmount) }), _jsx(TableCell, { className: "text-right", children: row.itemCount }), _jsx(TableCell, { className: "text-muted", children: format(parseISO(row.createdAt), "dd MMM yyyy") })] }, row.id))))] })), listQuery.data && listQuery.data.total > listQuery.data.pageSize ? (_jsxs("div", { className: "flex justify-center gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", disabled: page <= 1, onClick: () => setPage((p) => p - 1), children: "Previous" }), _jsxs("span", { className: "self-center text-body text-muted", children: ["Page ", page, " of ", Math.ceil(listQuery.data.total / listQuery.data.pageSize)] }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", disabled: page * listQuery.data.pageSize >= listQuery.data.total, onClick: () => setPage((p) => p + 1), children: "Next" })] })) : null, _jsx(SlideOver, { isOpen: createOpen, onClose: () => setCreateOpen(false), title: "Create purchase order", className: "max-w-[48rem]", children: _jsxs("form", { className: "space-y-4", onSubmit: createForm.handleSubmit((v) => createMutation.mutate(v)), children: [_jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Supplier" }), _jsxs("select", { className: "mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-body", value: createForm.watch("supplierId") ?? "", onChange: (e) => createForm.setValue("supplierId", e.target.value, { shouldValidate: true }), children: [_jsx("option", { value: "", children: "Select supplier\u2026" }), (suppliersQuery.data ?? []).map((s) => (_jsx("option", { value: s.id, children: s.name }, s.id)))] }), createForm.formState.errors.supplierId ? (_jsx("p", { className: "mt-1 text-body text-danger", children: createForm.formState.errors.supplierId.message })) : null] }), _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Expected delivery" }), _jsx("div", { className: "mt-1", children: _jsx(DatePicker, { value: createForm.watch("expectedDeliveryDate") ?? null, onChange: (d) => createForm.setValue("expectedDeliveryDate", d, { shouldValidate: true }), placeholder: "Select date" }) })] }), _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Notes" }), _jsx("textarea", { className: "min-h-[4rem] rounded-lg border border-border bg-surface px-3 py-2 text-body", ...createForm.register("notes") })] }), _jsxs("div", { children: [_jsx("h3", { className: "mb-2 text-body font-semibold text-primary", children: "Line items" }), _jsx("div", { className: "space-y-3", children: fields.map((field, idx) => (_jsx(PoLineRow, { index: idx, items: itemsQuery.data ?? [], remove: () => remove(idx), register: createForm.register, setValue: createForm.setValue, watch: createForm.watch, errors: createForm.formState.errors.lineItems?.[idx] }, field.id))) }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", className: "mt-2", onClick: () => append({ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 }), children: "Add row" }), _jsxs("p", { className: "mt-3 text-body font-medium text-primary", children: ["Total: ", formatCurrency(liveTotal)] }), createForm.formState.errors.lineItems && typeof createForm.formState.errors.lineItems.message === "string" ? (_jsx("p", { className: "text-body text-danger", children: createForm.formState.errors.lineItems.message })) : null] }), createMutation.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(createMutation.error) })) : null, _jsxs("div", { className: "flex justify-end gap-2 border-t border-border pt-4", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setCreateOpen(false), children: "Cancel" }), _jsx(Button, { type: "submit", loading: createMutation.isPending, children: "Create" })] })] }) }), _jsx(SlideOver, { isOpen: Boolean(detailId), onClose: () => {
                    setDetailId(null);
                    setEditDraftOpen(false);
                }, title: po ? `PO ${po.poNumber}` : "Purchase order", className: "max-w-[48rem]", children: detailQuery.isLoading ? (_jsx(Spinner, {})) : detailQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(detailQuery.error) })) : po ? (_jsx(PoDetailBody, { po: po, editDraftOpen: editDraftOpen, setEditDraftOpen: setEditDraftOpen, items: itemsQuery.data ?? [], onOpenCancel: () => setCancelPo(po), onOpenReceipt: () => setReceiptPo(po), sendMutation: sendMutation })) : null }), _jsxs(Modal, { open: Boolean(cancelPo), title: "Cancel purchase order", dismissible: !cancelMutation.isPending, onClose: () => !cancelMutation.isPending && setCancelPo(null), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setCancelPo(null), children: "Back" }), _jsx(Button, { type: "button", variant: "destructive", loading: cancelMutation.isPending, disabled: !cancelReason.trim(), onClick: () => cancelPo && cancelMutation.mutate({ id: cancelPo.id, reason: cancelReason.trim() }), children: "Confirm cancel" })] }), children: [_jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label text-muted", children: "Reason (required)" }), _jsx("textarea", { className: "min-h-[5rem] rounded-lg border border-border bg-surface px-3 py-2 text-body", value: cancelReason, onChange: (e) => setCancelReason(e.target.value) })] }), cancelMutation.isError ? (_jsx("p", { className: "mt-2 text-body text-danger", children: getApiErrorMessage(cancelMutation.error) })) : null] }), receiptPo ? (_jsx(ReceiptModal, { po: receiptPo, items: itemsQuery.data ?? [], onClose: () => setReceiptPo(null), onSuccess: () => {
                    void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(receiptPo.id) });
                    void queryClient.invalidateQueries({
                        predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
                    });
                    if (outletId)
                        void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
                    setReceiptPo(null);
                } })) : null] }));
}
function PoLineRow({ index, items, remove, register, setValue, watch, errors, }) {
    const [q, setQ] = useState("");
    const itemId = watch(`lineItems.${index}.inventoryItemId`);
    const qty = watch(`lineItems.${index}.quantityOrdered`);
    const cost = watch(`lineItems.${index}.unitCost`);
    const filtered = useMemo(() => {
        const t = q.trim().toLowerCase();
        if (!t)
            return items.slice(0, 40);
        return items.filter((i) => i.name.toLowerCase().includes(t)).slice(0, 40);
    }, [items, q]);
    const lineTotal = (Number(qty) || 0) * (Number(cost) || 0);
    return (_jsxs("div", { className: "rounded-lg border border-border p-3", children: [_jsxs("div", { className: "mb-2 flex items-start justify-between gap-2", children: [_jsxs("span", { className: "text-label text-muted", children: ["Line ", index + 1] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", className: "text-danger", onClick: remove, children: "Remove" })] }), _jsx(Input, { className: "mb-2", placeholder: "Search items\u2026", value: q, onChange: (e) => setQ(e.target.value) }), _jsx("div", { className: "max-h-32 overflow-y-auto rounded border border-border", children: filtered.map((it) => (_jsxs("button", { type: "button", className: cn("block w-full px-2 py-1.5 text-left text-body hover:bg-surface", itemId === it.id && "bg-accent/10 font-medium"), onClick: () => {
                        setValue(`lineItems.${index}.inventoryItemId`, it.id, { shouldValidate: true });
                        setQ(it.name);
                    }, children: [it.name, " ", _jsxs("span", { className: "text-muted", children: ["(", it.unit, ")"] })] }, it.id))) }), errors?.inventoryItemId ? (_jsx("p", { className: "mt-1 text-body text-danger", children: errors.inventoryItemId.message })) : null, _jsxs("div", { className: "mt-2 grid gap-2 sm:grid-cols-3", children: [_jsx(Input, { label: "Quantity", type: "number", step: "0.001", ...register(`lineItems.${index}.quantityOrdered`) }), _jsx(Input, { label: "Unit cost", type: "number", step: "0.01", ...register(`lineItems.${index}.unitCost`) }), _jsxs("div", { className: "flex flex-col justify-end", children: [_jsx("span", { className: "text-label text-muted", children: "Line total" }), _jsx("span", { className: "text-body font-medium tabular-nums", children: formatCurrency(lineTotal) })] })] }), errors?.quantityOrdered ? (_jsx("p", { className: "text-body text-danger", children: errors.quantityOrdered.message })) : null, errors?.unitCost ? _jsx("p", { className: "text-body text-danger", children: errors.unitCost.message }) : null] }));
}
function DraftPoEditForm({ po, items, onCancel, onDone, }) {
    const queryClient = useQueryClient();
    const form = useForm({
        resolver: zodResolver(patchDraftSchema),
        defaultValues: {
            notes: po.notes ?? "",
            expectedDeliveryDate: po.expectedDeliveryDate ? parseISO(po.expectedDeliveryDate) : null,
            lineItems: po.lineItems.map((l) => ({
                inventoryItemId: l.inventoryItemId,
                quantityOrdered: l.quantityOrdered,
                unitCost: l.unitCost,
            })),
        },
    });
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "lineItems" });
    const watched = form.watch("lineItems");
    const liveTotal = useMemo(() => (watched ?? []).reduce((s, l) => s + (Number(l.quantityOrdered) || 0) * (Number(l.unitCost) || 0), 0), [watched]);
    const patchMutation = useMutation({
        mutationFn: async (v) => {
            await api.patch(`/inventory/purchase-orders/${po.id}`, {
                notes: v.notes?.trim() || null,
                expectedDeliveryDate: v.expectedDeliveryDate ? v.expectedDeliveryDate.toISOString() : null,
                lineItems: v.lineItems.map((l) => ({
                    inventoryItemId: l.inventoryItemId,
                    quantityOrdered: l.quantityOrdered,
                    unitCost: l.unitCost,
                })),
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(po.id) });
            void queryClient.invalidateQueries({
                predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
            });
            emitToast("PO updated", "info");
            onDone();
        },
    });
    return (_jsxs("form", { className: "space-y-4 border-b border-border pb-4", onSubmit: form.handleSubmit((v) => patchMutation.mutate(v)), children: [_jsx("h3", { className: "text-body font-semibold text-primary", children: "Edit draft" }), _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Expected delivery" }), _jsx("div", { className: "mt-1", children: _jsx(DatePicker, { value: form.watch("expectedDeliveryDate") ?? null, onChange: (d) => form.setValue("expectedDeliveryDate", d, { shouldValidate: true }), placeholder: "Select date" }) })] }), _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Notes" }), _jsx("textarea", { className: "min-h-[4rem] rounded-lg border border-border bg-surface px-3 py-2 text-body", ...form.register("notes") })] }), _jsx("div", { className: "space-y-3", children: fields.map((field, idx) => (_jsx(PoLineRow, { index: idx, items: items, remove: () => remove(idx), register: form.register, setValue: form.setValue, watch: form.watch, errors: form.formState.errors.lineItems?.[idx] }, field.id))) }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => append({ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 }), children: "Add row" }), _jsxs("p", { className: "text-body font-medium", children: ["Total: ", formatCurrency(liveTotal)] }), patchMutation.isError ? _jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(patchMutation.error) }) : null, _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onCancel, children: "Cancel edit" }), _jsx(Button, { type: "submit", loading: patchMutation.isPending, children: "Save changes" })] })] }));
}
function PoDetailBody({ po, editDraftOpen, setEditDraftOpen, items, onOpenCancel, onOpenReceipt, sendMutation, }) {
    const st = po.status;
    const showDraftActions = st === "draft";
    const showSentActions = st === "sent" || st === "partially_received";
    const readOnly = st === "received" || st === "cancelled" || st === "closed_with_variance";
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Badge, { variant: poBadgeVariant(st), className: poBadgeClass(st), children: po.statusBadge.label }), _jsxs("span", { className: "text-muted", children: ["Created ", format(parseISO(po.createdAt), "dd MMM yyyy HH:mm")] })] }), _jsxs("p", { className: "text-body", children: [_jsx("span", { className: "text-muted", children: "Supplier:" }), " ", _jsx("span", { className: "font-medium text-primary", children: po.supplier.name })] }), _jsxs("p", { className: "text-body text-muted", children: ["Expected delivery:", " ", po.expectedDeliveryDate ? format(parseISO(po.expectedDeliveryDate), "dd MMM yyyy") : "—"] }), _jsxs("p", { className: "text-body font-semibold", children: ["Total: ", formatCurrency(po.totalAmount)] }), !readOnly && showDraftActions ? (_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setEditDraftOpen(true), children: "Edit PO" }), _jsx(Button, { type: "button", loading: sendMutation.isPending, onClick: () => sendMutation.mutate(po.id), children: "Send to supplier" }), _jsx(Button, { type: "button", variant: "ghost", className: "text-danger", onClick: onOpenCancel, children: "Cancel PO" })] })) : null, !readOnly && showSentActions && st === "sent" ? (_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", onClick: onOpenReceipt, children: "Record receipt" }), _jsx(Button, { type: "button", variant: "ghost", className: "text-danger", onClick: onOpenCancel, children: "Cancel PO" })] })) : null, !readOnly && st === "partially_received" ? (_jsx("div", { className: "flex flex-wrap gap-2", children: _jsx(Button, { type: "button", onClick: onOpenReceipt, children: "Record more receipts" }) })) : null, editDraftOpen && st === "draft" ? (_jsx(DraftPoEditForm, { po: po, items: items, onCancel: () => setEditDraftOpen(false), onDone: () => setEditDraftOpen(false) })) : null, _jsxs(Table, { columnTemplate: "minmax(140px,1.4fr) 72px minmax(72px,0.8fr) minmax(72px,0.8fr) minmax(72px,0.8fr) minmax(88px,1fr)", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Item" }), _jsx(TableCell, { children: "Unit" }), _jsx(TableCell, { className: "text-right", children: "Ordered" }), _jsx(TableCell, { className: "text-right", children: "Received" }), _jsx(TableCell, { className: "text-right", children: "Unit cost" }), _jsx(TableCell, { className: "text-right", children: "Line total" })] }), po.lineItems.map((l) => {
                        const full = l.quantityReceived >= l.quantityOrdered;
                        const partial = l.quantityReceived > 0 && l.quantityReceived < l.quantityOrdered;
                        return (_jsxs(TableRow, { children: [_jsx(TableCell, { children: l.itemName }), _jsx(TableCell, { className: "text-muted", children: l.unit }), _jsx(TableCell, { className: "text-right tabular-nums", children: l.quantityOrdered }), _jsx(TableCell, { className: cn("text-right tabular-nums font-medium", full && "text-success", partial && "text-warning", l.quantityReceived === 0 && "text-muted"), children: l.quantityReceived }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(l.unitCost) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(l.quantityOrdered * l.unitCost) })] }, l.id));
                    })] }), _jsxs("section", { children: [_jsx("h3", { className: "mb-2 text-body font-semibold text-primary", children: "Receipt history" }), po.receiptHistory.length === 0 ? (_jsx("p", { className: "text-muted", children: "No receipts yet." })) : (_jsx("ul", { className: "space-y-2", children: po.receiptHistory.map((r) => (_jsxs("li", { className: "rounded-lg border border-border bg-surface/40 px-3 py-2 text-body", children: [_jsx("span", { className: "font-medium", children: format(parseISO(r.receivedAt), "dd MMM yyyy HH:mm") }), _jsxs("span", { className: "ml-2 text-muted", children: [r.itemName, " \u00D7 ", r.quantityReceived, " @ ", formatCurrency(r.unitCost)] }), _jsx("span", { className: "ml-2 text-muted", children: r.receivedByName ?? "—" })] }, r.batchId))) }))] })] }));
}
function ReceiptModal({ po, items, onClose, onSuccess, }) {
    const trackByItemId = useMemo(() => new Map(items.map((i) => [i.id, i.trackExpiry])), [items]);
    const lineByLineId = useMemo(() => new Map(po.lineItems.map((l) => [l.id, l])), [po.lineItems]);
    const lines = po.lineItems.filter((l) => l.quantityReceived < l.quantityOrdered);
    const [rows, setRows] = useState(() => lines.map((l) => ({
        lineItemId: l.id,
        itemName: l.itemName,
        unit: l.unit,
        ordered: l.quantityOrdered,
        already: l.quantityReceived,
        qtyNow: "",
        unitCost: String(l.unitCost),
        expiryDate: "",
        error: "",
    })));
    const [deliveryComplete, setDeliveryComplete] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitErr, setSubmitErr] = useState(null);
    const summary = useMemo(() => {
        return rows.reduce((s, r) => {
            const q = parseFloat(r.qtyNow);
            const c = parseFloat(r.unitCost);
            if (!Number.isFinite(q) || !Number.isFinite(c) || q <= 0)
                return s;
            return s + q * c;
        }, 0);
    }, [rows]);
    const submit = async () => {
        setSubmitErr(null);
        let ok = true;
        const next = rows.map((r) => {
            const max = r.ordered - r.already;
            const q = parseFloat(r.qtyNow);
            if (!r.qtyNow.trim())
                return { ...r, error: "" };
            if (!Number.isFinite(q) || q <= 0) {
                ok = false;
                return { ...r, error: "Enter a positive quantity" };
            }
            if (q > max + 1e-9) {
                ok = false;
                return { ...r, error: `Max ${max}` };
            }
            return { ...r, error: "" };
        });
        setRows(next);
        if (!ok)
            return;
        const receivedItems = next
            .filter((r) => r.qtyNow.trim() && parseFloat(r.qtyNow) > 0)
            .map((r) => {
            const invId = lineByLineId.get(r.lineItemId)?.inventoryItemId;
            const track = invId ? trackByItemId.get(invId) : false;
            return {
                lineItemId: r.lineItemId,
                quantityReceived: parseFloat(r.qtyNow),
                unitCost: parseFloat(r.unitCost) || 0,
                expiryDate: track && r.expiryDate ? r.expiryDate : null,
            };
        });
        if (receivedItems.length === 0) {
            setSubmitErr("Enter at least one quantity to receive.");
            return;
        }
        setSubmitting(true);
        try {
            await api.post(`/inventory/purchase-orders/${po.id}/receive`, {
                receivedItems,
                deliveryComplete,
            });
            emitToast(`Stock received — ${receivedItems
                .map((x) => {
                const name = lineByLineId.get(x.lineItemId)?.itemName ?? "Item";
                return `${name} (${x.quantityReceived})`;
            })
                .join(", ")}`, "info");
            onSuccess();
        }
        catch (e) {
            setSubmitErr(getApiErrorMessage(e));
        }
        finally {
            setSubmitting(false);
        }
    };
    return (_jsxs(Modal, { open: true, title: `Record stock receipt — ${po.poNumber}`, dismissible: !submitting, onClose: submitting ? undefined : onClose, className: "max-w-lg", footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, disabled: submitting, children: "Close" }), _jsx(Button, { type: "button", loading: submitting, onClick: () => void submit(), children: "Submit receipt" })] }), children: [_jsx("div", { className: "max-h-[60vh] space-y-3 overflow-y-auto pr-1", children: lines.length === 0 ? (_jsx("p", { className: "text-muted", children: "All lines fully received." })) : (rows.map((r, i) => {
                    const invId = lineByLineId.get(r.lineItemId)?.inventoryItemId;
                    const track = invId ? trackByItemId.get(invId) : false;
                    return (_jsxs("div", { className: "rounded-lg border border-border p-3", children: [_jsxs("p", { className: "font-medium text-primary", children: [r.itemName, " ", _jsxs("span", { className: "text-muted", children: ["(", r.unit, ")"] })] }), _jsxs("p", { className: "text-label text-muted", children: ["Ordered ", r.ordered, " \u00B7 Already received ", r.already] }), _jsxs("div", { className: "mt-2 grid gap-2 sm:grid-cols-2", children: [_jsx(Input, { label: "Qty now", type: "number", step: "0.001", value: r.qtyNow, onChange: (e) => {
                                            const v = e.target.value;
                                            setRows((prev) => prev.map((x, j) => (j === i ? { ...x, qtyNow: v, error: "" } : x)));
                                        } }), _jsx(Input, { label: "Unit cost", type: "number", step: "0.01", value: r.unitCost, onChange: (e) => {
                                            const v = e.target.value;
                                            setRows((prev) => prev.map((x, j) => (j === i ? { ...x, unitCost: v } : x)));
                                        } })] }), track ? (_jsx(Input, { className: "mt-2", label: "Expiry date", type: "date", value: r.expiryDate, onChange: (e) => {
                                    const v = e.target.value;
                                    setRows((prev) => prev.map((x, j) => (j === i ? { ...x, expiryDate: v } : x)));
                                } })) : null, r.error ? _jsx("p", { className: "mt-1 text-body text-danger", children: r.error }) : null] }, r.lineItemId));
                })) }), _jsxs("label", { className: "mt-3 flex items-center gap-2 text-body", children: [_jsx("input", { type: "checkbox", checked: deliveryComplete, onChange: (e) => setDeliveryComplete(e.target.checked) }), "Mark supplier delivery complete (short shipments \u2192 closed with variance)"] }), _jsxs("p", { className: "mt-2 text-body font-medium", children: ["Total value receiving: ", formatCurrency(summary)] }), submitErr ? _jsx("p", { className: "mt-2 text-body text-danger", children: submitErr }) : null] }));
}
