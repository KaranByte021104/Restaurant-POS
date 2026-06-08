import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Select } from "../../components/ui/Select";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { usePermission } from "../../hooks/usePermission";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useMenuRealtime } from "../../hooks/useMenuRealtime";
function flattenParents(nodes, depth = 0, skipId) {
    const out = [];
    for (const n of nodes) {
        if (n.id === skipId)
            continue;
        out.push({ id: n.id, label: `${"— ".repeat(depth)}${n.name}` });
        out.push(...flattenParents(n.children, depth + 1, skipId));
    }
    return out;
}
export function CategoriesPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageMenu");
    useMenuRealtime(outletId);
    const [selectedRootId, setSelectedRootId] = useState(null);
    const [showAdd, setShowAdd] = useState(false);
    const [form, setForm] = useState({
        name: "",
        colorHex: "#64748b",
        kitchenStation: "",
        slaMins: "",
        parentId: "",
    });
    const [editing, setEditing] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [dragId, setDragId] = useState(null);
    const [formError, setFormError] = useState(null);
    const q = useQuery({
        queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/categories");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const roots = q.data ?? [];
    const selectedRoot = useMemo(() => {
        if (!selectedRootId)
            return roots[0] ?? null;
        return roots.find((r) => r.id === selectedRootId) ?? roots[0] ?? null;
    }, [roots, selectedRootId]);
    const rightList = selectedRoot?.children ?? [];
    const createMutation = useMutation({
        mutationFn: async () => {
            await api.post("/menu/categories", {
                name: form.name.trim(),
                colorHex: form.colorHex || null,
                kitchenStation: form.kitchenStation.trim() || null,
                slaMins: form.slaMins ? Number(form.slaMins) : null,
                parentCategoryId: form.parentId || null,
                sortOrder: 0,
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["menu"] });
            setShowAdd(false);
            setForm({ name: "", colorHex: "#64748b", kitchenStation: "", slaMins: "", parentId: "" });
            setFormError(null);
        },
        onError: (e) => setFormError(getApiErrorMessage(e)),
    });
    const patchMutation = useMutation({
        mutationFn: async () => {
            if (!editing)
                return;
            await api.patch(`/menu/categories/${editing.id}`, {
                name: form.name.trim(),
                colorHex: form.colorHex || null,
                kitchenStation: form.kitchenStation.trim() || null,
                slaMins: form.slaMins ? Number(form.slaMins) : null,
                parentCategoryId: form.parentId || null,
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["menu"] });
            setEditing(null);
            setFormError(null);
        },
        onError: (e) => setFormError(getApiErrorMessage(e)),
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/menu/categories/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["menu"] });
            setDeleteTarget(null);
        },
        onError: (e) => setFormError(getApiErrorMessage(e)),
    });
    const reorderMutation = useMutation({
        mutationFn: async (orders) => {
            const first = orders[0]?.id;
            if (!first)
                return;
            await api.post(`/menu/categories/${first}/reorder`, { orders });
        },
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["menu"] }),
    });
    const openEdit = (c) => {
        setEditing(c);
        setForm({
            name: c.name,
            colorHex: c.colorHex ?? "#64748b",
            kitchenStation: c.kitchenStation ?? "",
            slaMins: c.slaMins != null ? String(c.slaMins) : "",
            parentId: c.parentId ?? "",
        });
        setShowAdd(false);
        setFormError(null);
    };
    const reorderSiblings = (list, from, to) => {
        const next = [...list];
        const [m] = next.splice(from, 1);
        if (!m)
            return;
        next.splice(to, 0, m);
        const orders = next.map((c, i) => ({ id: c.id, sortOrder: i }));
        reorderMutation.mutate(orders);
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Outlet required." });
    }
    const parentOptionsForAdd = flattenParents(roots, 0);
    return (_jsxs("div", { className: "space-y-6", children: [_jsx("div", { className: "flex flex-wrap items-center gap-3", children: _jsxs(Link, { to: "/app/products", className: "inline-flex items-center gap-1 text-body text-accent hover:underline", children: [_jsx(ArrowLeft, { className: "h-4 w-4", strokeWidth: 1.75 }), "Back to products"] }) }), _jsx("h1", { className: "text-title font-semibold text-primary", children: "Categories" }), canManage ? (_jsx("div", { className: "flex flex-wrap gap-2", children: _jsx(Button, { type: "button", variant: "secondary", onClick: () => { setShowAdd((s) => !s); setEditing(null); setFormError(null); }, children: showAdd ? "Cancel add" : "Add category" }) })) : null, showAdd && canManage ? (_jsxs("div", { className: "rounded-xl border border-border bg-card p-4", children: [_jsx("h2", { className: "text-heading font-medium text-primary", children: "New category" }), formError ? _jsx("p", { className: "mt-2 text-body text-danger", children: formError }) : null, _jsxs("div", { className: "mt-4 grid gap-3 sm:grid-cols-2", children: [_jsx(Input, { label: "Name", value: form.name, onChange: (e) => setForm((f) => ({ ...f, name: e.target.value })) }), _jsxs("div", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Colour" }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "h-8 w-8 shrink-0 rounded-full border border-border", style: { backgroundColor: form.colorHex } }), _jsx(Input, { value: form.colorHex, onChange: (e) => setForm((f) => ({ ...f, colorHex: e.target.value })), placeholder: "#RRGGBB" })] })] }), _jsx(Input, { label: "Kitchen station", value: form.kitchenStation, onChange: (e) => setForm((f) => ({ ...f, kitchenStation: e.target.value })) }), _jsx(Input, { label: "SLA minutes", type: "number", min: 0, value: form.slaMins, onChange: (e) => setForm((f) => ({ ...f, slaMins: e.target.value })) }), _jsxs(Select, { label: "Parent category", value: form.parentId, onChange: (e) => setForm((f) => ({ ...f, parentId: e.target.value })), className: "sm:col-span-2", children: [_jsx("option", { value: "", children: "Top level (or under selected column)" }), parentOptionsForAdd.map((p) => (_jsx("option", { value: p.id, children: p.label }, p.id)))] })] }), _jsx(Button, { type: "button", className: "mt-4", loading: createMutation.isPending, onClick: () => createMutation.mutate(), children: "Save category" })] })) : null, editing && canManage ? (_jsxs("div", { className: "rounded-xl border border-border bg-card p-4", children: [_jsxs("h2", { className: "text-heading font-medium text-primary", children: ["Edit ", editing.name] }), formError ? _jsx("p", { className: "mt-2 text-body text-danger", children: formError }) : null, _jsxs("div", { className: "mt-4 grid gap-3 sm:grid-cols-2", children: [_jsx(Input, { label: "Name", value: form.name, onChange: (e) => setForm((f) => ({ ...f, name: e.target.value })) }), _jsxs("div", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Colour" }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "h-8 w-8 shrink-0 rounded-full border border-border", style: { backgroundColor: form.colorHex } }), _jsx(Input, { value: form.colorHex, onChange: (e) => setForm((f) => ({ ...f, colorHex: e.target.value })) })] })] }), _jsx(Input, { label: "Kitchen station", value: form.kitchenStation, onChange: (e) => setForm((f) => ({ ...f, kitchenStation: e.target.value })) }), _jsx(Input, { label: "SLA minutes", type: "number", min: 0, value: form.slaMins, onChange: (e) => setForm((f) => ({ ...f, slaMins: e.target.value })) }), _jsxs(Select, { label: "Parent", value: form.parentId, onChange: (e) => setForm((f) => ({ ...f, parentId: e.target.value })), className: "sm:col-span-2", children: [_jsx("option", { value: "", children: "Top level" }), flattenParents(roots, 0, editing.id).map((p) => (_jsx("option", { value: p.id, children: p.label }, p.id)))] })] }), _jsxs("div", { className: "mt-4 flex gap-2", children: [_jsx(Button, { type: "button", loading: patchMutation.isPending, onClick: () => patchMutation.mutate(), children: "Save" }), _jsx(Button, { type: "button", variant: "secondary", onClick: () => setEditing(null), children: "Cancel" })] })] })) : null, _jsxs("div", { className: "grid gap-4 lg:grid-cols-2", children: [_jsxs("div", { className: "rounded-xl border border-border bg-card", children: [_jsx("div", { className: "border-b border-border px-4 py-3 text-label font-semibold uppercase tracking-wide text-muted", children: "Top-level categories" }), _jsx("ul", { className: "divide-y divide-border", children: roots.map((c, idx) => (_jsxs("li", { draggable: canManage, onDragStart: () => setDragId(c.id), onDragOver: (e) => e.preventDefault(), onDrop: () => {
                                        if (!canManage || !dragId || dragId === c.id)
                                            return;
                                        const from = roots.findIndex((x) => x.id === dragId);
                                        if (from < 0)
                                            return;
                                        reorderSiblings(roots, from, idx);
                                        setDragId(null);
                                    }, className: `flex cursor-pointer items-center gap-3 px-4 py-3 ${selectedRoot?.id === c.id ? "bg-accent/10" : "hover:bg-surface/60"}`, onClick: () => setSelectedRootId(c.id), children: [_jsx("span", { className: "h-3 w-3 shrink-0 rounded-full border border-border", style: { backgroundColor: c.colorHex ?? "#ccc" } }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate font-medium text-primary", children: c.name }), _jsxs("p", { className: "text-label text-muted", children: [c.activeItemCount, " items \u00B7 sort ", c.sortOrder] })] }), canManage ? (_jsxs("div", { className: "flex shrink-0 gap-1", children: [_jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface hover:text-primary", onClick: (e) => { e.stopPropagation(); openEdit(c); }, children: _jsx(Pencil, { className: "h-4 w-4", strokeWidth: 1.75 }) }), _jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface hover:text-danger", onClick: (e) => { e.stopPropagation(); setDeleteTarget(c); }, children: _jsx(Trash2, { className: "h-4 w-4", strokeWidth: 1.75 }) })] })) : null] }, c.id))) })] }), _jsxs("div", { className: "rounded-xl border border-border bg-card", children: [_jsxs("div", { className: "border-b border-border px-4 py-3 text-label font-semibold uppercase tracking-wide text-muted", children: ["Subcategories ", selectedRoot ? `of ${selectedRoot.name}` : ""] }), _jsx("ul", { className: "divide-y divide-border", children: rightList.length === 0 ? (_jsx("li", { className: "px-4 py-8 text-center text-body text-muted", children: "No subcategories. Select a parent on the left." })) : (rightList.map((c, idx) => (_jsxs("li", { draggable: canManage, onDragStart: () => setDragId(c.id), onDragOver: (e) => e.preventDefault(), onDrop: () => {
                                        if (!canManage || !dragId || dragId === c.id)
                                            return;
                                        const from = rightList.findIndex((x) => x.id === dragId);
                                        if (from < 0)
                                            return;
                                        reorderSiblings(rightList, from, idx);
                                        setDragId(null);
                                    }, className: "flex items-center gap-3 px-4 py-3 hover:bg-surface/60", children: [_jsx("span", { className: "h-3 w-3 shrink-0 rounded-full border border-border", style: { backgroundColor: c.colorHex ?? "#ccc" } }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate font-medium text-primary", children: c.name }), _jsxs("p", { className: "text-label text-muted", children: [c.activeItemCount, " items \u00B7 sort ", c.sortOrder] })] }), canManage ? (_jsxs("div", { className: "flex shrink-0 gap-1", children: [_jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface hover:text-primary", onClick: () => openEdit(c), children: _jsx(Pencil, { className: "h-4 w-4", strokeWidth: 1.75 }) }), _jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface hover:text-danger", onClick: () => setDeleteTarget(c), children: _jsx(Trash2, { className: "h-4 w-4", strokeWidth: 1.75 }) })] })) : null] }, c.id)))) })] })] }), deleteTarget ? (_jsx(Modal, { open: true, dismissible: true, title: "Delete category?", onClose: () => setDeleteTarget(null), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setDeleteTarget(null), children: "Cancel" }), _jsx(Button, { type: "button", variant: "destructive", loading: deleteMutation.isPending, onClick: () => deleteMutation.mutate(deleteTarget.id), children: "Delete" })] }), children: _jsx("p", { className: "text-body text-muted", children: deleteTarget.activeItemCount > 0
                        ? `This category tree has ${deleteTarget.activeItemCount} active item(s). Deletion may be blocked until items are moved.`
                        : "This category will be hidden from the menu." }) })) : null] }));
}
