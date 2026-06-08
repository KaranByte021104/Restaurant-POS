import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Flame, MoreHorizontal, PackagePlus, Pencil, Plus, SlidersHorizontal, Wrench } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { z } from "zod";
import { DropdownMenu } from "../../components/ui/DropdownMenu";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Toggle } from "../../components/ui/Toggle";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { inventoryMovementLabel } from "../../lib/inventoryLabels";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(140px,1.4fr) minmax(100px,1fr) 72px minmax(100px,0.9fr) 88px 88px minmax(100px,1fr) minmax(120px,1fr) 72px";
const UNIT_OPTIONS = ["kg", "g", "L", "ml", "pcs", "box"];
const itemFormSchema = z.object({
    name: z.string().min(1, "Name is required"),
    sku: z.string().optional(),
    unit: z.string().min(1, "Unit is required"),
    category: z.string().optional(),
    reorderThreshold: z.coerce.number().nonnegative(),
    trackExpiry: z.boolean(),
    expiryAlertDays: z.coerce.number().int().min(0).max(3650),
    valuationMethod: z.enum(["fifo", "wac"]),
});
const stockInSchema = z.object({
    inventoryItemId: z.string().uuid("Select an item"),
    quantityReceived: z.coerce.number().positive(),
    unitCost: z.coerce.number().nonnegative(),
    expiryDate: z.string().optional(),
    supplierId: z.string().optional(),
});
const adjustSchema = z.object({
    quantity: z.coerce.number().positive(),
    movementType: z.enum(["adjustment", "transfer"]),
    notes: z.string().min(1, "Notes are required"),
});
function valuationLabel(v) {
    const u = v.toLowerCase();
    if (u === "fifo")
        return "FIFO";
    if (u === "wac" || u.includes("weight"))
        return "WAC";
    return v.toUpperCase();
}
function MovementRowIcon({ type }) {
    if (type === "stock_in")
        return _jsx(ArrowDown, { className: "h-4 w-4 text-success", strokeWidth: 1.75, "aria-hidden": true });
    if (type === "wastage")
        return _jsx(Flame, { className: "h-4 w-4 text-warning", strokeWidth: 1.75, "aria-hidden": true });
    if (type === "adjustment" || type === "transfer") {
        return _jsx(Wrench, { className: "h-4 w-4 text-muted", strokeWidth: 1.75, "aria-hidden": true });
    }
    return _jsx(ArrowUp, { className: "h-4 w-4 text-danger", strokeWidth: 1.75, "aria-hidden": true });
}
function expiryCellClass(isSoon, hasDate) {
    if (!hasDate)
        return "text-muted";
    return isSoon ? "font-medium text-warning" : "text-primary";
}
export function InventoryItemsPage() {
    const merchantId = useAuthStore((s) => s.user?.merchant_id);
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState("");
    const [lowStockOnly, setLowStockOnly] = useState(searchParams.get("lowStock") === "1");
    const [expiringOnly, setExpiringOnly] = useState(searchParams.get("expiring") === "1");
    const [detailId, setDetailId] = useState(null);
    const [addOpen, setAddOpen] = useState(false);
    const [editId, setEditId] = useState(null);
    const [stockInOpen, setStockInOpen] = useState(false);
    const [stockInPrefillItemId, setStockInPrefillItemId] = useState(null);
    const [adjustItem, setAdjustItem] = useState(null);
    useEffect(() => {
        setLowStockOnly(searchParams.get("lowStock") === "1");
        setExpiringOnly(searchParams.get("expiring") === "1");
    }, [searchParams]);
    const syncLowStockUrl = useCallback((on) => {
        setLowStockOnly(on);
        const next = new URLSearchParams(searchParams);
        if (on)
            next.set("lowStock", "1");
        else
            next.delete("lowStock");
        setSearchParams(next, { replace: true });
    }, [searchParams, setSearchParams]);
    const syncExpiringUrl = useCallback((on) => {
        setExpiringOnly(on);
        const next = new URLSearchParams(searchParams);
        if (on)
            next.set("expiring", "1");
        else
            next.delete("expiring");
        setSearchParams(next, { replace: true });
    }, [searchParams, setSearchParams]);
    const listQuery = useQuery({
        queryKey: outletId
            ? [...queryKeys.inventory.items(outletId), search.trim(), category, lowStockOnly]
            : ["inventory", "items", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/items", {
                params: {
                    search: search.trim() || undefined,
                    category: category || undefined,
                    isLowStock: lowStockOnly ? "true" : undefined,
                },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const rows = useMemo(() => {
        let r = listQuery.data ?? [];
        if (expiringOnly)
            r = r.filter((x) => x.isExpiringSoon);
        return r;
    }, [listQuery.data, expiringOnly]);
    const categories = useMemo(() => {
        const set = new Set();
        for (const it of listQuery.data ?? []) {
            if (it.category?.trim())
                set.add(it.category.trim());
        }
        return [...set].sort((a, b) => a.localeCompare(b));
    }, [listQuery.data]);
    const detailQuery = useQuery({
        queryKey: detailId ? queryKeys.inventory.itemDetail(detailId) : ["inventory", "item", "none"],
        queryFn: async () => {
            const res = await api.get(`/inventory/items/${detailId}`);
            return res.data;
        },
        enabled: Boolean(detailId && outletId),
    });
    const suppliersQuery = useQuery({
        queryKey: merchantId ? queryKeys.inventory.suppliers(merchantId, "") : ["inventory", "suppliers", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/suppliers");
            return res.data;
        },
        enabled: Boolean(merchantId),
    });
    const editQuery = useQuery({
        queryKey: editId ? queryKeys.inventory.itemDetail(editId) : ["inventory", "itemEdit", "none"],
        queryFn: async () => {
            const res = await api.get(`/inventory/items/${editId}`);
            return res.data;
        },
        enabled: Boolean(editId),
    });
    const itemForm = useForm({
        resolver: zodResolver(itemFormSchema),
        defaultValues: {
            name: "",
            sku: "",
            unit: "pcs",
            category: "",
            reorderThreshold: 0,
            trackExpiry: false,
            expiryAlertDays: 7,
            valuationMethod: "fifo",
        },
    });
    const editForm = useForm({
        resolver: zodResolver(itemFormSchema),
    });
    useEffect(() => {
        if (!editId || !editQuery.data)
            return;
        const d = editQuery.data;
        const vm = d.valuationMethod.toLowerCase() === "wac" ? "wac" : "fifo";
        editForm.reset({
            name: d.name,
            sku: d.sku ?? "",
            unit: d.unit,
            category: d.category ?? "",
            reorderThreshold: d.reorderThreshold,
            trackExpiry: d.trackExpiry,
            expiryAlertDays: d.expiryAlertDays,
            valuationMethod: vm,
        });
    }, [editId, editQuery.data, editForm]);
    const createMutation = useMutation({
        mutationFn: async (body) => {
            await api.post("/inventory/items", {
                name: body.name.trim(),
                sku: body.sku?.trim() || null,
                unit: body.unit.trim(),
                category: body.category?.trim() || null,
                reorderThreshold: body.reorderThreshold,
                trackExpiry: body.trackExpiry,
                expiryAlertDays: body.expiryAlertDays,
                valuationMethod: body.valuationMethod,
            });
        },
        onSuccess: () => {
            if (outletId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
            emitToast("Item created", "info");
            setAddOpen(false);
            itemForm.reset();
        },
    });
    const patchMutation = useMutation({
        mutationFn: async ({ id, body }) => {
            await api.patch(`/inventory/items/${id}`, {
                name: body.name.trim(),
                sku: body.sku?.trim() || null,
                unit: body.unit.trim(),
                category: body.category?.trim() || null,
                reorderThreshold: body.reorderThreshold,
                trackExpiry: body.trackExpiry,
                expiryAlertDays: body.expiryAlertDays,
                valuationMethod: body.valuationMethod,
            });
        },
        onSuccess: (_, v) => {
            if (outletId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.itemDetail(v.id) });
            emitToast("Item updated", "info");
            setEditId(null);
        },
    });
    const stockInForm = useForm({
        resolver: zodResolver(stockInSchema),
        defaultValues: {
            inventoryItemId: "",
            quantityReceived: 1,
            unitCost: 0,
            expiryDate: "",
            supplierId: "",
        },
    });
    useEffect(() => {
        if (!stockInOpen)
            return;
        const id = stockInPrefillItemId ?? detailId ?? "";
        stockInForm.reset({
            inventoryItemId: id,
            quantityReceived: 1,
            unitCost: 0,
            expiryDate: "",
            supplierId: "",
        });
    }, [stockInOpen, stockInPrefillItemId, detailId, stockInForm]);
    const stockInMutation = useMutation({
        mutationFn: async (body) => {
            await api.post("/inventory/stock-in", {
                inventoryItemId: body.inventoryItemId,
                quantityReceived: body.quantityReceived,
                unitCost: body.unitCost,
                expiryDate: body.expiryDate ? new Date(body.expiryDate).toISOString() : null,
                supplierId: body.supplierId?.trim() ? body.supplierId : null,
                purchaseOrderId: null,
            });
        },
        onSuccess: (_, v) => {
            if (outletId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.itemDetail(v.inventoryItemId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.batches(v.inventoryItemId) });
            const item = (listQuery.data ?? []).find((x) => x.id === v.inventoryItemId);
            emitToast(`Stock received — ${item?.name ?? "Item"} +${v.quantityReceived} ${item?.unit ?? ""}`.trim(), "info");
            setStockInOpen(false);
            setStockInPrefillItemId(null);
        },
    });
    const adjustForm = useForm({
        resolver: zodResolver(adjustSchema),
        defaultValues: { quantity: 1, movementType: "adjustment", notes: "" },
    });
    useEffect(() => {
        if (adjustItem)
            adjustForm.reset({ quantity: 1, movementType: "adjustment", notes: "" });
    }, [adjustItem, adjustForm]);
    const adjustMutation = useMutation({
        mutationFn: async (body) => {
            await api.post("/inventory/stock-out", {
                inventoryItemId: body.inventoryItemId,
                quantity: body.quantity,
                movementType: body.movementType,
                notes: body.notes,
            });
        },
        onSuccess: (_, v) => {
            if (outletId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.itemDetail(v.inventoryItemId) });
            emitToast("Stock adjusted", "info");
            setAdjustItem(null);
        },
    });
    const detail = detailQuery.data;
    const trackExpiryForStockIn = detail?.trackExpiry ?? (listQuery.data ?? []).find((x) => x.id === stockInForm.watch("inventoryItemId"))?.trackExpiry;
    const exportCsv = () => {
        const header = ["Name", "SKU", "Unit", "Category", "Current stock", "Reorder threshold", "Valuation", "Status"];
        const csvRows = rows.map((r) => {
            const statuses = [r.isLowStock ? "Low stock" : "", r.isExpiringSoon ? "Expiring soon" : ""]
                .filter(Boolean)
                .join("; ");
            return [
                JSON.stringify(r.name),
                JSON.stringify(r.sku ?? ""),
                JSON.stringify(r.unit),
                JSON.stringify(r.category ?? ""),
                r.currentStock,
                r.reorderThreshold,
                JSON.stringify(valuationLabel(r.valuationMethod)),
                JSON.stringify(statuses),
            ].join(",");
        });
        const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
        downloadFile(blob, `inventory-items-${new Date().toISOString().slice(0, 10)}.csv`);
    };
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between", children: [_jsxs("div", { className: "flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center", children: [_jsx(Input, { className: "sm:max-w-xs", placeholder: "Search items\u2026", value: search, onChange: (e) => setSearch(e.target.value), "aria-label": "Search inventory items" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-card px-3 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent sm:max-w-[11rem]", value: category, onChange: (e) => setCategory(e.target.value), "aria-label": "Filter by category", children: [_jsx("option", { value: "", children: "All categories" }), categories.map((c) => (_jsx("option", { value: c, children: c }, c)))] })] }), _jsxs("div", { className: "flex flex-wrap items-center gap-3", children: [_jsxs("label", { className: "flex items-center gap-2 text-body text-muted", children: [_jsx(Toggle, { checked: lowStockOnly, onChange: syncLowStockUrl, "aria-label": "Low stock only" }), "Low stock only"] }), _jsxs("label", { className: "flex items-center gap-2 text-body text-muted", children: [_jsx(Toggle, { checked: expiringOnly, onChange: syncExpiringUrl, "aria-label": "Expiring soon only" }), "Expiring soon"] }), _jsx(Button, { type: "button", variant: "secondary", onClick: () => {
                                    setStockInPrefillItemId(null);
                                    setStockInOpen(true);
                                }, children: "Record stock receipt" }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: exportCsv, children: "Export CSV" }), _jsxs(Button, { type: "button", onClick: () => setAddOpen(true), children: [_jsx(Plus, { className: "mr-1 h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }), "Add item"] })] })] }), listQuery.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : listQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(listQuery.error) })) : (_jsx("div", { className: "overflow-x-auto", children: _jsxs(Table, { columnTemplate: COLS, className: "min-w-[1020px] overflow-x-hidden overflow-y-visible", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Name" }), _jsx(TableCell, { children: "SKU" }), _jsx(TableCell, { children: "Unit" }), _jsx(TableCell, { children: "Category" }), _jsx(TableCell, { className: "text-right", children: "Stock" }), _jsx(TableCell, { className: "text-right", children: "Reorder" }), _jsx(TableCell, { children: "Valuation" }), _jsx(TableCell, { children: "Status" }), _jsx(TableCell, { className: "px-1", children: "\u00A0" })] }), rows.length === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { className: "py-10 text-center text-muted", style: { gridColumn: "1 / -1" }, children: "No items match your filters." }) })) : (rows.map((row) => (_jsxs(TableRow, { onClick: () => setDetailId(row.id), children: [_jsx(TableCell, { className: "font-medium text-primary", children: row.name }), _jsx(TableCell, { className: row.sku ? "text-primary" : "text-muted", children: row.sku || "—" }), _jsx(TableCell, { children: row.unit }), _jsx(TableCell, { className: "text-muted", children: row.category || "—" }), _jsx(TableCell, { className: "text-right tabular-nums", children: row.currentStock }), _jsx(TableCell, { className: "text-right tabular-nums text-muted", children: row.reorderThreshold }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: valuationLabel(row.valuationMethod) }) }), _jsx(TableCell, { children: _jsxs("span", { className: "flex flex-wrap gap-1", children: [row.isLowStock ? (_jsx(Badge, { variant: "danger", className: "text-label", children: "Low stock" })) : null, row.isExpiringSoon ? (_jsx(Badge, { variant: "warning", className: "text-label", children: "Expiring soon" })) : null, !row.isLowStock && !row.isExpiringSoon ? _jsx(Badge, { variant: "neutral", children: "Normal" }) : null] }) }), _jsx(TableCell, { className: "px-2", onClick: (e) => {
                                        e.stopPropagation();
                                    }, children: _jsx(DropdownMenu, { align: "right", trigger: _jsx(MoreHorizontal, { className: "h-4 w-4", strokeWidth: 1.75 }), items: [
                                            {
                                                label: "Adjust stock",
                                                icon: _jsx(SlidersHorizontal, { className: "h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }),
                                                onClick: () => setAdjustItem(row),
                                            },
                                            {
                                                label: "Add stock",
                                                icon: _jsx(PackagePlus, { className: "h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }),
                                                onClick: () => {
                                                    setStockInPrefillItemId(row.id);
                                                    setStockInOpen(true);
                                                },
                                            },
                                            {
                                                label: "Edit",
                                                icon: _jsx(Pencil, { className: "h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }),
                                                onClick: () => setEditId(row.id),
                                            },
                                        ] }) })] }, row.id))))] }) })), _jsx(SlideOver, { isOpen: addOpen, onClose: () => setAddOpen(false), title: "Add inventory item", zIndex: 320, children: _jsxs("form", { className: "flex flex-col gap-4", onSubmit: itemForm.handleSubmit((v) => createMutation.mutate(v)), children: [_jsx(Input, { label: "Item name", ...itemForm.register("name"), error: itemForm.formState.errors.name?.message }), _jsx(Input, { label: "SKU (optional)", ...itemForm.register("sku") }), _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Unit" }), _jsx(Input, { list: "inv-unit-preset", ...itemForm.register("unit"), className: "mt-1", placeholder: "e.g. kg, pcs" }), _jsx("datalist", { id: "inv-unit-preset", children: UNIT_OPTIONS.map((u) => (_jsx("option", { value: u }, u))) }), itemForm.formState.errors.unit ? (_jsx("p", { className: "mt-1 text-body text-danger", children: itemForm.formState.errors.unit.message })) : null] }), _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Category (optional)" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-card px-3 text-body", value: itemForm.watch("category") ?? "", onChange: (e) => itemForm.setValue("category", e.target.value), children: [_jsx("option", { value: "", children: "Select\u2026" }), categories.map((c) => (_jsx("option", { value: c, children: c }, c)))] })] }), _jsx(Input, { label: "Reorder threshold", type: "number", min: 0, step: "0.001", ...itemForm.register("reorderThreshold"), error: itemForm.formState.errors.reorderThreshold?.message }), _jsxs("label", { className: "flex items-center gap-2 text-body", children: [_jsx("input", { type: "checkbox", className: "rounded border-border", checked: itemForm.watch("trackExpiry"), onChange: (e) => itemForm.setValue("trackExpiry", e.target.checked) }), "Track expiry"] }), itemForm.watch("trackExpiry") ? (_jsx(Input, { label: "Expiry alert (days before)", type: "number", min: 0, ...itemForm.register("expiryAlertDays") })) : null, _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Valuation" }), _jsx("div", { className: "mt-2 inline-flex rounded-lg border border-border p-0.5", children: ["fifo", "wac"].map((m) => (_jsx("button", { type: "button", className: cn("rounded-md px-3 py-1.5 text-body font-medium transition-colors", itemForm.watch("valuationMethod") === m ? "bg-accent text-white" : "text-muted hover:text-primary"), onClick: () => itemForm.setValue("valuationMethod", m), children: m === "fifo" ? "FIFO" : "Weighted avg." }, m))) })] }), createMutation.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(createMutation.error) })) : null, _jsx(Button, { type: "submit", loading: createMutation.isPending, children: "Save" })] }) }), _jsx(SlideOver, { isOpen: Boolean(editId), onClose: () => setEditId(null), title: "Edit inventory item", zIndex: 320, children: editQuery.isLoading ? (_jsx(Spinner, {})) : (_jsxs("form", { className: "flex flex-col gap-4", onSubmit: editForm.handleSubmit((v) => {
                        if (!editId)
                            return;
                        patchMutation.mutate({ id: editId, body: v });
                    }), children: [_jsx(Input, { label: "Item name", ...editForm.register("name"), error: editForm.formState.errors.name?.message }), _jsx(Input, { label: "SKU (optional)", ...editForm.register("sku") }), _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Unit" }), _jsx(Input, { list: "inv-unit-preset-edit", ...editForm.register("unit"), className: "mt-1" }), _jsx("datalist", { id: "inv-unit-preset-edit", children: UNIT_OPTIONS.map((u) => (_jsx("option", { value: u }, u))) })] }), _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Category (optional)" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-card px-3 text-body", value: editForm.watch("category") ?? "", onChange: (e) => editForm.setValue("category", e.target.value), children: [_jsx("option", { value: "", children: "Select\u2026" }), categories.map((c) => (_jsx("option", { value: c, children: c }, c)))] })] }), _jsx(Input, { label: "Reorder threshold", type: "number", min: 0, step: "0.001", ...editForm.register("reorderThreshold") }), _jsxs("label", { className: "flex items-center gap-2 text-body", children: [_jsx("input", { type: "checkbox", className: "rounded border-border", checked: editForm.watch("trackExpiry"), onChange: (e) => editForm.setValue("trackExpiry", e.target.checked) }), "Track expiry"] }), editForm.watch("trackExpiry") ? (_jsx(Input, { label: "Expiry alert (days)", type: "number", min: 0, ...editForm.register("expiryAlertDays") })) : null, _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Valuation" }), _jsx("div", { className: "mt-2 inline-flex rounded-lg border border-border p-0.5", children: ["fifo", "wac"].map((m) => (_jsx("button", { type: "button", className: cn("rounded-md px-3 py-1.5 text-body font-medium transition-colors", editForm.watch("valuationMethod") === m ? "bg-accent text-white" : "text-muted hover:text-primary"), onClick: () => editForm.setValue("valuationMethod", m), children: m === "fifo" ? "FIFO" : "Weighted avg." }, m))) })] }), patchMutation.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(patchMutation.error) })) : null, _jsx(Button, { type: "submit", loading: patchMutation.isPending, children: "Save changes" })] })) }), _jsx(SlideOver, { isOpen: stockInOpen, onClose: () => {
                    setStockInOpen(false);
                    setStockInPrefillItemId(null);
                }, title: "Record stock receipt", zIndex: 320, children: _jsxs("form", { className: "flex flex-col gap-4", onSubmit: stockInForm.handleSubmit((v) => stockInMutation.mutate(v)), children: [_jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Item" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-card px-3 text-body", ...stockInForm.register("inventoryItemId"), children: [_jsx("option", { value: "", children: "Select\u2026" }), (listQuery.data ?? []).map((it) => (_jsx("option", { value: it.id, children: it.name }, it.id)))] }), stockInForm.formState.errors.inventoryItemId ? (_jsx("p", { className: "text-body text-danger", children: stockInForm.formState.errors.inventoryItemId.message })) : null] }), _jsx(Input, { label: "Quantity received", type: "number", min: 0, step: "0.001", ...stockInForm.register("quantityReceived") }), _jsx(Input, { label: "Unit cost", type: "number", min: 0, step: "0.0001", ...stockInForm.register("unitCost") }), trackExpiryForStockIn ? (_jsx(Input, { label: "Expiry date (optional)", type: "date", ...stockInForm.register("expiryDate") })) : null, _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Supplier" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-card px-3 text-body", ...stockInForm.register("supplierId"), children: [_jsx("option", { value: "", children: "No supplier" }), (suppliersQuery.data ?? []).map((s) => (_jsx("option", { value: s.id, children: s.name }, s.id)))] })] }), stockInMutation.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(stockInMutation.error) })) : null, _jsx(Button, { type: "submit", loading: stockInMutation.isPending, children: "Receive stock" })] }) }), _jsx(SlideOver, { isOpen: Boolean(detailId), onClose: () => setDetailId(null), title: "Item detail", className: "max-w-4xl", zIndex: 300, children: detailQuery.isLoading ? (_jsx(Spinner, {})) : detail ? (_jsxs("div", { className: "space-y-8", children: [_jsxs("div", { children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-2", children: [_jsxs("div", { children: [_jsx("h3", { className: "text-heading font-semibold text-primary", children: detail.name }), _jsxs("p", { className: "mt-1 text-body text-muted", children: ["SKU: ", detail.sku || "—"] })] }), _jsxs("div", { className: "text-right", children: [_jsx("p", { className: "text-title font-semibold tabular-nums text-primary", children: detail.currentStock }), _jsxs("p", { className: "text-label text-muted", children: [detail.unit, " on hand"] })] })] }), detail.isLowStock ? (_jsx(Badge, { variant: "danger", className: "mt-2", children: "Low stock" })) : null, _jsxs("div", { className: "mt-4 flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", onClick: () => {
                                                setStockInPrefillItemId(detail.id);
                                                setStockInOpen(true);
                                            }, children: "Add stock" }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setEditId(detail.id), children: "Edit item" })] })] }), _jsxs("section", { children: [_jsx("h4", { className: "mb-2 text-body font-semibold text-primary", children: "Active batches" }), _jsxs(Table, { columnTemplate: "minmax(100px,1fr) 88px 88px minmax(100px,1fr) minmax(100px,1fr)", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Received" }), _jsx(TableCell, { className: "text-right", children: "Remaining" }), _jsx(TableCell, { className: "text-right", children: "Unit cost" }), _jsx(TableCell, { children: "Expiry" }), _jsx(TableCell, { children: "Supplier" })] }), detail.batches.length === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { className: "py-6 text-center text-muted", style: { gridColumn: "1 / -1" }, children: "No batches yet." }) })) : (detail.batches.map((b) => {
                                            const exp = b.expiryDate ? new Date(b.expiryDate) : null;
                                            const soon = exp &&
                                                detail.trackExpiry &&
                                                exp.getTime() - Date.now() <= detail.expiryAlertDays * 86_400_000;
                                            return (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "text-muted", children: new Date(b.receivedAt).toLocaleDateString() }), _jsx(TableCell, { className: "text-right tabular-nums", children: b.quantityRemaining }), _jsx(TableCell, { className: "text-right tabular-nums", children: b.unitCost.toFixed(4) }), _jsx(TableCell, { className: expiryCellClass(Boolean(soon), Boolean(exp)), children: !detail.trackExpiry ? "—" : exp ? exp.toLocaleDateString() : "—" }), _jsx(TableCell, { className: "text-muted", children: b.supplierName || "—" })] }, b.id));
                                        }))] })] }), _jsxs("section", { children: [_jsx("h4", { className: "mb-2 text-body font-semibold text-primary", children: "Last 20 movements" }), _jsx("ul", { className: "space-y-2", children: detail.movements.map((m) => {
                                        const inflow = m.quantity > 0;
                                        const note = m.notes ?? m.reason;
                                        return (_jsxs("li", { className: "flex items-start gap-3 rounded-lg border border-border bg-surface/40 px-3 py-2", children: [_jsx(MovementRowIcon, { type: m.movementType }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("p", { className: "text-body text-primary", children: [_jsxs("span", { className: inflow ? "font-medium text-success" : "font-medium text-danger", children: [inflow ? "+" : "−", Math.abs(m.quantity)] }), _jsx("span", { className: "ml-2 text-muted", children: m.movementLabel ?? inventoryMovementLabel(m.movementType) })] }), _jsxs("p", { className: "text-label text-muted", children: [new Date(m.recordedAt).toLocaleString(), m.staffName ? ` · ${m.staffName}` : ""] }), note ? _jsx("p", { className: "mt-0.5 text-body text-muted", children: note }) : null] })] }, m.id));
                                    }) })] })] })) : null }), adjustItem ? (_jsxs(Modal, { open: true, dismissible: true, title: "Adjust stock", onClose: () => setAdjustItem(null), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setAdjustItem(null), children: "Cancel" }), _jsx(Button, { type: "submit", form: "adjust-stock-form", loading: adjustMutation.isPending, children: "Deduct" })] }), children: [_jsx("p", { className: "mb-3 text-body text-muted", children: adjustItem.name }), _jsxs("form", { id: "adjust-stock-form", className: "flex flex-col gap-3", onSubmit: adjustForm.handleSubmit((v) => adjustMutation.mutate({ ...v, inventoryItemId: adjustItem.id })), children: [_jsx(Input, { label: "Quantity to deduct", type: "number", min: 0, step: "0.001", ...adjustForm.register("quantity") }), _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Reason type" }), _jsx("div", { className: "mt-2 inline-flex rounded-lg border border-border p-0.5", children: ["adjustment", "transfer"].map((m) => (_jsx("button", { type: "button", className: cn("rounded-md px-3 py-1.5 text-body font-medium capitalize transition-colors", adjustForm.watch("movementType") === m ? "bg-accent text-white" : "text-muted hover:text-primary"), onClick: () => adjustForm.setValue("movementType", m), children: m }, m))) })] }), _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Notes" }), _jsx("textarea", { className: "min-h-[5rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-accent", ...adjustForm.register("notes") })] }), adjustMutation.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(adjustMutation.error) })) : null] })] })) : null] }));
}
