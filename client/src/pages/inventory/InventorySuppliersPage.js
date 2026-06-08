import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { MoreHorizontal, Pencil, Plus, UserX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DropdownMenu } from "../../components/ui/DropdownMenu";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { GSTIN_REGEX } from "../../lib/gstin";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
const COLS = "minmax(150px,1.5fr) minmax(120px,1fr) minmax(110px,1fr) minmax(170px,1.4fr) minmax(120px,1fr) minmax(120px,1fr) 88px 76px";
const PAYMENT_TERMS_PRESETS = ["Net 30", "Net 15", "COD", "Advance"];
const supplierSchema = z.object({
    name: z.string().min(1, "Name is required"),
    contactName: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    address: z.string().optional(),
    gstin: z
        .string()
        .optional()
        .refine((v) => !v || v.length === 0 || (v.length === 15 && GSTIN_REGEX.test(v.toUpperCase())), {
        message: "GSTIN must be 15 characters in valid format",
    }),
    paymentTerms: z.string().optional(),
});
function poStatusVariant(status) {
    if (status === "received")
        return "success";
    if (status === "cancelled")
        return "neutral";
    if (status === "sent" || status === "draft")
        return "warning";
    if (status === "partially_received" || status === "closed_with_variance")
        return "warning";
    return "neutral";
}
export function InventorySuppliersPage() {
    const merchantId = useAuthStore((s) => s.user?.merchant_id);
    const queryClient = useQueryClient();
    const [search, setSearch] = useState("");
    const [panelOpen, setPanelOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [deactivateRow, setDeactivateRow] = useState(null);
    const listQuery = useQuery({
        queryKey: merchantId ? queryKeys.inventory.suppliers(merchantId, search.trim()) : ["inventory", "suppliers", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/suppliers", {
                params: search.trim() ? { search: search.trim() } : {},
            });
            return res.data;
        },
        enabled: Boolean(merchantId),
    });
    const detailQuery = useQuery({
        queryKey: editingId ? queryKeys.inventory.supplierDetail(editingId) : ["inventory", "supplier", "none"],
        queryFn: async () => {
            const res = await api.get(`/inventory/suppliers/${editingId}`);
            return res.data;
        },
        enabled: Boolean(editingId && panelOpen),
    });
    const form = useForm({
        resolver: zodResolver(supplierSchema),
        defaultValues: {
            name: "",
            contactName: "",
            phone: "",
            email: "",
            address: "",
            gstin: "",
            paymentTerms: "",
        },
    });
    useEffect(() => {
        const d = detailQuery.data;
        if (!d || !panelOpen)
            return;
        form.reset({
            name: d.name,
            contactName: d.contactName ?? "",
            phone: d.phone ?? "",
            email: d.email ?? "",
            address: d.address ?? "",
            gstin: d.gstin ?? "",
            paymentTerms: d.paymentTerms ?? "",
        });
    }, [detailQuery.data, panelOpen, form]);
    const openCreate = () => {
        setEditingId(null);
        form.reset({
            name: "",
            contactName: "",
            phone: "",
            email: "",
            address: "",
            gstin: "",
            paymentTerms: "",
        });
        setPanelOpen(true);
    };
    const openEdit = (id) => {
        setEditingId(id);
        setPanelOpen(true);
    };
    const saveMutation = useMutation({
        mutationFn: async (v) => {
            const body = {
                name: v.name.trim(),
                contactName: v.contactName?.trim() || null,
                phone: v.phone?.trim() || null,
                email: v.email?.trim() || null,
                address: v.address?.trim() || null,
                gstin: v.gstin?.trim().toUpperCase() || null,
                paymentTerms: v.paymentTerms?.trim() || null,
            };
            if (editingId) {
                await api.patch(`/inventory/suppliers/${editingId}`, body);
            }
            else {
                await api.post("/inventory/suppliers", body);
            }
        },
        onSuccess: () => {
            if (merchantId) {
                void queryClient.invalidateQueries({
                    predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "suppliers" && q.queryKey[2] === merchantId,
                });
            }
            if (editingId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.supplierDetail(editingId) });
            emitToast(editingId ? "Supplier updated" : "Supplier created", "info");
            setPanelOpen(false);
            setEditingId(null);
        },
    });
    const deactivateMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/inventory/suppliers/${id}`);
        },
        onSuccess: () => {
            if (merchantId) {
                void queryClient.invalidateQueries({
                    predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "suppliers" && q.queryKey[2] === merchantId,
                });
            }
            emitToast("Supplier deactivated", "info");
            setDeactivateRow(null);
        },
    });
    const history = useMemo(() => (detailQuery.data?.purchaseOrders ?? []).slice(0, 10), [detailQuery.data]);
    const onConfirmDeactivate = () => {
        if (!deactivateRow)
            return;
        if (deactivateRow.activeOrderCount > 0) {
            emitToast("This supplier has open purchase orders. Close or cancel them first.", "error");
            setDeactivateRow(null);
            return;
        }
        deactivateMutation.mutate(deactivateRow.id);
    };
    const exportCsv = () => {
        const rows = listQuery.data ?? [];
        const header = ["Supplier name", "Contact", "Phone", "Email", "GST number", "Payment terms", "Active orders"];
        const csvRows = rows.map((r) => [
            JSON.stringify(r.name),
            JSON.stringify(r.contactName ?? ""),
            JSON.stringify(r.phone ?? ""),
            JSON.stringify(r.email ?? ""),
            JSON.stringify(r.gstin ?? ""),
            JSON.stringify(r.paymentTerms ?? ""),
            r.activeOrderCount,
        ].join(","));
        const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
        downloadFile(blob, `inventory-suppliers-${new Date().toISOString().slice(0, 10)}.csv`);
    };
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsx(Input, { className: "max-w-xs", placeholder: "Search suppliers\u2026", value: search, onChange: (e) => setSearch(e.target.value) }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: exportCsv, children: "Export CSV" }), _jsxs(Button, { type: "button", onClick: openCreate, className: "gap-2", children: [_jsx(Plus, { className: "h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }), "Add supplier"] })] })] }), listQuery.isLoading ? (_jsx(Spinner, {})) : listQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(listQuery.error) })) : (_jsxs(Table, { columnTemplate: COLS, className: "overflow-x-hidden overflow-y-visible", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Supplier name" }), _jsx(TableCell, { children: "Contact" }), _jsx(TableCell, { children: "Phone" }), _jsx(TableCell, { children: "Email" }), _jsx(TableCell, { children: "GST number" }), _jsx(TableCell, { children: "Payment terms" }), _jsx(TableCell, { children: "Active orders" }), _jsx(TableCell, { className: "text-right", children: "Actions" })] }), (listQuery.data?.length ?? 0) === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { className: "py-8 text-center text-muted", style: { gridColumn: "1 / -1" }, children: "No suppliers yet." }) })) : (listQuery.data.map((row) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: _jsx("button", { type: "button", className: "font-medium text-accent hover:underline", onClick: () => openEdit(row.id), children: row.name }) }), _jsx(TableCell, { className: "truncate text-muted", title: row.contactName ?? "—", children: row.contactName ?? "—" }), _jsx(TableCell, { className: "truncate text-muted", title: row.phone ?? "—", children: row.phone ?? "—" }), _jsx(TableCell, { className: "truncate text-muted", title: row.email ?? "—", children: row.email ?? "—" }), _jsx(TableCell, { className: "truncate text-muted", title: row.gstin ?? "—", children: row.gstin ?? "—" }), _jsx(TableCell, { className: "truncate text-muted", title: row.paymentTerms ?? "", children: row.paymentTerms ?? "—" }), _jsx(TableCell, { children: _jsx(Badge, { variant: row.activeOrderCount > 0 ? "warning" : "neutral", children: row.activeOrderCount }) }), _jsx(TableCell, { className: "px-2 text-right", children: _jsx(DropdownMenu, { trigger: _jsx(MoreHorizontal, { className: "h-4 w-4", strokeWidth: 1.75 }), items: [
                                        {
                                            label: "Edit",
                                            icon: _jsx(Pencil, { className: "h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }),
                                            onClick: () => openEdit(row.id),
                                        },
                                        {
                                            label: "Deactivate supplier…",
                                            icon: _jsx(UserX, { className: "h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }),
                                            destructive: true,
                                            onClick: () => setDeactivateRow(row),
                                        },
                                    ] }) })] }, row.id))))] })), _jsx(SlideOver, { isOpen: panelOpen, onClose: () => {
                    setPanelOpen(false);
                    setEditingId(null);
                }, title: editingId ? "Edit supplier" : "Add supplier", children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((v) => saveMutation.mutate(v)), children: [_jsx(Input, { label: "Name", ...form.register("name"), error: form.formState.errors.name?.message }), _jsx(Input, { label: "Contact name", ...form.register("contactName") }), _jsx(Input, { label: "Phone", ...form.register("phone") }), _jsx(Input, { label: "Email", type: "email", ...form.register("email") }), _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Address" }), _jsx("textarea", { className: "min-h-[5rem] rounded-lg border border-border bg-surface px-3 py-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-accent", ...form.register("address") })] }), _jsx(Input, { label: "GST number", placeholder: "15-character GSTIN", ...form.register("gstin"), error: form.formState.errors.gstin?.message }), _jsxs("label", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Payment terms" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-card px-3 text-body", value: form.watch("paymentTerms") ?? "", onChange: (e) => form.setValue("paymentTerms", e.target.value), children: [_jsx("option", { value: "", children: "\u2014" }), PAYMENT_TERMS_PRESETS.map((term) => (_jsx("option", { value: term, children: term }, term)))] })] }), editingId && detailQuery.isLoading ? (_jsx(Spinner, {})) : editingId && detailQuery.data ? (_jsxs("section", { className: "border-t border-border pt-4", children: [_jsx("h3", { className: "mb-2 text-body font-semibold text-primary", children: "Purchase history" }), _jsx("ul", { className: "space-y-2 text-body", children: history.length === 0 ? (_jsx("li", { className: "text-muted", children: "No purchase orders yet." })) : (history.map((po) => (_jsxs("li", { className: "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface/50 px-3 py-2", children: [_jsx(Link, { to: "/app/inventory/purchase-orders", state: { openPoId: po.id }, className: "font-medium text-accent hover:underline", onClick: () => setPanelOpen(false), children: po.poNumber }), _jsx("span", { className: "text-muted", children: format(parseISO(po.createdAt), "dd MMM yyyy") }), _jsx(Badge, { variant: poStatusVariant(po.status), children: po.status.replace(/_/g, " ") }), _jsx("span", { className: "tabular-nums text-primary", children: po.totalAmount.toFixed(2) })] }, po.id)))) })] })) : null, saveMutation.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(saveMutation.error) })) : null, _jsxs("div", { className: "flex justify-end gap-2 border-t border-border pt-4", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setPanelOpen(false), children: "Cancel" }), _jsx(Button, { type: "submit", loading: saveMutation.isPending, children: "Save" })] })] }) }), _jsxs(Modal, { open: Boolean(deactivateRow), title: "Deactivate supplier?", dismissible: !deactivateMutation.isPending, onClose: () => !deactivateMutation.isPending && setDeactivateRow(null), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setDeactivateRow(null), children: "Cancel" }), _jsx(Button, { type: "button", variant: "destructive", loading: deactivateMutation.isPending, onClick: onConfirmDeactivate, children: "Confirm deactivate" })] }), children: [_jsxs("p", { className: "text-body text-muted", children: [deactivateRow?.name ?? "", " will be hidden from active lists. This cannot be undone from the UI."] }), deactivateMutation.isError ? (_jsx("p", { className: "mt-2 text-body text-danger", children: getApiErrorMessage(deactivateMutation.error) })) : null] })] }));
}
