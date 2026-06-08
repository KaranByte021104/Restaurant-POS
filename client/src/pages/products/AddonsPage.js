import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { Badge } from "../../components/ui/Badge";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useMenuRealtime } from "../../hooks/useMenuRealtime";
const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
export function AddonsPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageMenu");
    useMenuRealtime(outletId);
    const [openId, setOpenId] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [name, setName] = useState("");
    const [selectionType, setSelectionType] = useState("single");
    const [minSel, setMinSel] = useState("0");
    const [maxSel, setMaxSel] = useState("1");
    const [isRequired, setIsRequired] = useState(false);
    const [items, setItems] = useState([{ clientKey: newKey(), name: "", price: "0" }]);
    const [formError, setFormError] = useState(null);
    const q = useQuery({
        queryKey: outletId ? queryKeys.menu.addonGroups(outletId) : ["menu", "addonGroups", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/addon-groups");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const resetForm = () => {
        setEditingId(null);
        setName("");
        setSelectionType("single");
        setMinSel("0");
        setMaxSel("1");
        setIsRequired(false);
        setItems([{ clientKey: newKey(), name: "", price: "0" }]);
        setFormError(null);
    };
    const loadEdit = (g) => {
        setEditingId(g.id);
        setName(g.name);
        setSelectionType(g.selectionType === "multiple" ? "multiple" : "single");
        setMinSel(String(g.minSelections));
        setMaxSel(String(g.maxSelections));
        setIsRequired(g.isRequired);
        setItems(g.items.map((it) => ({
            clientKey: it.id,
            id: it.id,
            name: it.name,
            price: String(it.price),
        })));
        setShowForm(true);
        setFormError(null);
    };
    const saveMutation = useMutation({
        mutationFn: async () => {
            const parsedItems = items.map((it, i) => {
                const price = Number(it.price);
                if (!it.name.trim() || Number.isNaN(price) || price < 0)
                    throw new Error("Each addon needs a name and valid price.");
                return {
                    ...(it.id ? { id: it.id } : {}),
                    name: it.name.trim(),
                    price,
                    sortOrder: i,
                };
            });
            const body = {
                name: name.trim(),
                selectionType,
                minSelections: Number(minSel) || 0,
                maxSelections: Number(maxSel) || 0,
                isRequired,
                items: parsedItems,
            };
            if (editingId) {
                await api.patch(`/menu/addon-groups/${editingId}`, body);
            }
            else {
                await api.post("/menu/addon-groups", body);
            }
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["menu"] });
            setShowForm(false);
            resetForm();
        },
        onError: (e) => setFormError(getApiErrorMessage(e)),
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/menu/addon-groups/${id}`);
        },
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["menu"] }),
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    if (!outletId)
        return _jsx("p", { className: "text-body text-muted", children: "Outlet required." });
    const groups = q.data ?? [];
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs(Link, { to: "/app/products", className: "inline-flex items-center gap-1 text-body text-accent hover:underline", children: [_jsx(ArrowLeft, { className: "h-4 w-4", strokeWidth: 1.75 }), "Back to products"] }), _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Addon groups" }), canManage ? (_jsx(Button, { type: "button", onClick: () => {
                            resetForm();
                            setShowForm(true);
                        }, children: "Add group" })) : null] }), showForm && canManage ? (_jsxs("div", { className: "rounded-xl border border-border bg-card p-4", children: [_jsx("h2", { className: "text-heading font-medium text-primary", children: editingId ? "Edit group" : "New group" }), formError ? _jsx("p", { className: "mt-2 text-body text-danger", children: formError }) : null, _jsxs("div", { className: "mt-4 grid gap-3 sm:grid-cols-2", children: [_jsx(Input, { label: "Group name", value: name, onChange: (e) => setName(e.target.value) }), _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Selection type" }), _jsxs("div", { className: "mt-2 inline-flex rounded-lg border border-border p-0.5", children: [_jsx("button", { type: "button", className: `rounded-md px-3 py-1.5 text-body ${selectionType === "single" ? "bg-accent text-white" : "text-muted"}`, onClick: () => setSelectionType("single"), children: "Single" }), _jsx("button", { type: "button", className: `rounded-md px-3 py-1.5 text-body ${selectionType === "multiple" ? "bg-accent text-white" : "text-muted"}`, onClick: () => setSelectionType("multiple"), children: "Multiple" })] })] }), _jsx(Input, { label: "Min selections", type: "number", min: 0, value: minSel, onChange: (e) => setMinSel(e.target.value) }), _jsx(Input, { label: "Max selections", type: "number", min: 0, value: maxSel, onChange: (e) => setMaxSel(e.target.value) }), _jsxs("label", { className: "flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 sm:col-span-2", children: [_jsx("span", { className: "text-body text-primary", children: "Required" }), _jsx("input", { type: "checkbox", className: "h-4 w-4 accent-accent", checked: isRequired, onChange: (e) => setIsRequired(e.target.checked) })] })] }), _jsxs("div", { className: "mt-4", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsx("span", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Addon items" }), _jsxs(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setItems((r) => [...r, { clientKey: newKey(), name: "", price: "0" }]), children: [_jsx(Plus, { className: "h-4 w-4", strokeWidth: 1.75 }), "Row"] })] }), _jsx("div", { className: "mt-2 space-y-2", children: items.map((row) => (_jsxs("div", { className: "flex flex-wrap items-end gap-2", children: [_jsx(Input, { label: "Name", value: row.name, onChange: (e) => setItems((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, name: e.target.value } : r))), className: "min-w-[10rem] flex-1" }), _jsx(Input, { label: "Price", type: "number", min: 0, step: "0.01", value: row.price, onChange: (e) => setItems((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, price: e.target.value } : r))), className: "w-28" }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", "aria-label": "Remove row", onClick: () => setItems((rs) => rs.filter((r) => r.clientKey !== row.clientKey)), children: _jsx(Trash2, { className: "h-4 w-4 text-danger", strokeWidth: 1.75 }) })] }, row.clientKey))) })] }), _jsxs("div", { className: "mt-4 flex gap-2", children: [_jsx(Button, { type: "button", loading: saveMutation.isPending, onClick: () => saveMutation.mutate(), children: "Save" }), _jsx(Button, { type: "button", variant: "secondary", onClick: () => { setShowForm(false); resetForm(); }, children: "Cancel" })] })] })) : null, _jsxs("div", { className: "space-y-3", children: [groups.map((g) => {
                        const open = openId === g.id;
                        return (_jsxs("div", { className: "rounded-xl border border-border bg-card", children: [_jsxs("button", { type: "button", className: "flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface/50", onClick: () => setOpenId(open ? null : g.id), children: [open ? _jsx(ChevronDown, { className: "h-4 w-4 shrink-0 text-muted" }) : _jsx(ChevronRight, { className: "h-4 w-4 shrink-0 text-muted" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "font-medium text-primary", children: g.name }), _jsxs("div", { className: "mt-1 flex flex-wrap gap-2", children: [_jsx(Badge, { variant: "neutral", children: g.selectionType }), g.isRequired ? _jsx(Badge, { variant: "warning", children: "Required" }) : null, _jsxs("span", { className: "text-label text-muted", children: [g.items.length, " items"] })] })] }), canManage ? (_jsxs("div", { className: "flex shrink-0 gap-2", onClick: (e) => e.stopPropagation(), children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => loadEdit(g), children: "Edit" }), _jsx(Button, { type: "button", size: "sm", variant: "destructive", loading: deleteMutation.isPending, onClick: () => deleteMutation.mutate(g.id), children: "Delete" })] })) : null] }), open ? (_jsx("ul", { className: "border-t border-border px-4 py-2", children: g.items.map((it) => (_jsxs("li", { className: "flex justify-between py-1.5 text-body text-primary", children: [_jsx("span", { children: it.name }), _jsxs("span", { className: "text-muted", children: ["\u20B9", it.price.toFixed(2)] })] }, it.id))) })) : null] }, g.id));
                    }), groups.length === 0 ? _jsx("p", { className: "text-body text-muted", children: "No addon groups yet." }) : null] })] }));
}
