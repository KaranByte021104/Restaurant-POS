import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { SlideOver } from "../../components/ui/SlideOver";
import { Badge } from "../../components/ui/Badge";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Toggle } from "../../components/ui/Toggle";
import { Input } from "../../components/ui/Input";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(0,1.3fr) 110px minmax(0,0.9fr) 120px minmax(0,1.1fr) minmax(100px,1fr) minmax(140px,1.2fr)";
function appliesLabel(a) {
    if (a === "all")
        return "All";
    if (a === "dine_in")
        return "Dine-In";
    if (a === "takeaway")
        return "Takeaway";
    return "Delivery";
}
export function AdditionalChargesSettingsPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageMenu");
    const [panelOpen, setPanelOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [name, setName] = useState("");
    const [chargeType, setChargeType] = useState("percentage");
    const [chargeValue, setChargeValue] = useState("");
    const [appliesTo, setAppliesTo] = useState("all");
    const [isTaxable, setIsTaxable] = useState(false);
    const [taxGroupId, setTaxGroupId] = useState("");
    const listQuery = useQuery({
        queryKey: outletId ? queryKeys.settings.additionalCharges(outletId) : ["additionalCharges", "none"],
        queryFn: async () => {
            const res = await api.get("/settings/additional-charges");
            return res.data;
        },
        enabled: Boolean(outletId && canManage),
    });
    const taxGroupsQuery = useQuery({
        queryKey: outletId ? queryKeys.settings.taxGroups(outletId) : ["taxGroups", "none"],
        queryFn: async () => {
            const res = await api.get("/settings/taxes");
            return res.data.filter((g) => g.isActive);
        },
        enabled: Boolean(outletId && canManage),
    });
    const invalidate = async () => {
        if (outletId) {
            await queryClient.invalidateQueries({ queryKey: queryKeys.settings.additionalCharges(outletId) });
            await queryClient.invalidateQueries({ queryKey: ["orders"] });
            await queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
        }
    };
    const createMutation = useMutation({
        mutationFn: async (body) => {
            const res = await api.post("/settings/additional-charges", body);
            return res.data;
        },
        onSuccess: async () => {
            await invalidate();
            emitToast("Charge created.", "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const patchMutation = useMutation({
        mutationFn: async (p) => {
            const res = await api.patch(`/settings/additional-charges/${p.id}`, p.body);
            return res.data;
        },
        onSuccess: async () => {
            await invalidate();
            emitToast("Charge updated.", "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const toggleMutation = useMutation({
        mutationFn: async (p) => {
            await api.patch(`/settings/additional-charges/${p.id}`, { isActive: p.isActive });
        },
        onMutate: async ({ id, isActive }) => {
            if (!outletId)
                return;
            await queryClient.cancelQueries({ queryKey: queryKeys.settings.additionalCharges(outletId) });
            const prev = queryClient.getQueryData(queryKeys.settings.additionalCharges(outletId));
            queryClient.setQueryData(queryKeys.settings.additionalCharges(outletId), (old) => (old ?? []).map((r) => (r.id === id ? { ...r, isActive } : r)));
            return { prev };
        },
        onError: (e, _p, ctx) => {
            if (outletId && ctx?.prev) {
                queryClient.setQueryData(queryKeys.settings.additionalCharges(outletId), ctx.prev);
            }
            emitToast(getApiErrorMessage(e));
        },
        onSettled: () => void invalidate(),
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/settings/additional-charges/${id}`);
        },
        onSuccess: async () => {
            await invalidate();
            emitToast("Charge removed.", "info");
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const closePanel = () => {
        setPanelOpen(false);
        setEditing(null);
        setName("");
        setChargeType("percentage");
        setChargeValue("");
        setAppliesTo("all");
        setIsTaxable(false);
        setTaxGroupId("");
    };
    const openCreate = () => {
        setEditing(null);
        closePanel();
        setPanelOpen(true);
    };
    const openEdit = (row) => {
        setEditing(row);
        setName(row.name);
        setChargeType(row.chargeType);
        setChargeValue(String(row.chargeValue));
        setAppliesTo(row.appliesTo);
        setIsTaxable(row.isTaxable);
        setTaxGroupId(row.taxGroupId ?? "");
        setPanelOpen(true);
    };
    const submit = () => {
        const val = parseFloat(chargeValue);
        if (!name.trim() || !Number.isFinite(val) || val <= 0) {
            emitToast("Enter a valid name and value.", "info");
            return;
        }
        if (isTaxable && !taxGroupId) {
            emitToast("Select a tax group for taxable charges.", "info");
            return;
        }
        const body = {
            name: name.trim(),
            chargeType,
            chargeValue: val,
            appliesTo,
            isTaxable,
            taxGroupId: isTaxable ? taxGroupId : null,
        };
        if (editing) {
            patchMutation.mutate({ id: editing.id, body });
        }
        else {
            createMutation.mutate(body);
        }
    };
    const confirmDelete = (row) => {
        if (!window.confirm(`Remove charge “${row.name}”?`))
            return;
        deleteMutation.mutate(row.id);
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet." });
    }
    if (!canManage) {
        return _jsx("p", { className: "text-body text-muted", children: "You don't have permission." });
    }
    const rows = listQuery.data ?? [];
    const busy = createMutation.isPending || patchMutation.isPending;
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-xl font-semibold text-primary", children: "Additional charges" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Service charge, packaging, and other bill add-ons." })] }), _jsx(Button, { type: "button", onClick: openCreate, children: "Add charge" })] }), listQuery.isLoading ? (_jsx("p", { className: "text-muted", children: "Loading\u2026" })) : listQuery.isError ? (_jsx("p", { className: "text-danger", children: "Could not load charges." })) : (_jsxs(Table, { columnTemplate: COLS, className: "text-body", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Name" }), _jsx(TableCell, { children: "Type" }), _jsx(TableCell, { children: "Value" }), _jsx(TableCell, { children: "Applies to" }), _jsx(TableCell, { children: "Taxable" }), _jsx(TableCell, { children: "Active" }), _jsx(TableCell, { className: "text-right", children: "Actions" })] }), rows.map((c) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "font-medium text-primary", children: c.name }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: c.chargeType === "percentage" ? "Percentage" : "Flat" }) }), _jsx(TableCell, { children: c.chargeType === "percentage" ? `${c.chargeValue}%` : formatCurrency(c.chargeValue) }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: appliesLabel(c.appliesTo) }) }), _jsx(TableCell, { children: c.isTaxable ? (_jsxs("span", { className: "text-body text-primary", children: ["Yes", c.taxGroupName ? ` · ${c.taxGroupName}` : ""] })) : (_jsx("span", { className: "text-muted", children: "No" })) }), _jsx(TableCell, { children: _jsx(Toggle, { checked: c.isActive, disabled: toggleMutation.isPending, "aria-label": `${c.name} active`, onChange: (on) => toggleMutation.mutate({ id: c.id, isActive: on }) }) }), _jsx(TableCell, { className: "text-right", children: _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => openEdit(c), children: "Edit" }), _jsx(Button, { type: "button", size: "sm", variant: "ghost", onClick: () => confirmDelete(c), children: "Delete" })] }) })] }, c.id)))] })), _jsx(SlideOver, { isOpen: panelOpen, onClose: closePanel, title: editing ? "Edit charge" : "Add charge", children: _jsxs("div", { className: "space-y-4", children: [_jsx(Input, { label: "Name", value: name, onChange: (e) => setName(e.target.value), placeholder: "Service charge" }), _jsxs("div", { children: [_jsx("span", { className: "mb-2 block text-label text-muted", children: "Type" }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: chargeType === "percentage" ? "primary" : "secondary", onClick: () => setChargeType("percentage"), children: "Percentage" }), _jsx(Button, { type: "button", size: "sm", variant: chargeType === "flat" ? "primary" : "secondary", onClick: () => setChargeType("flat"), children: "Flat amount" })] })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: chargeType === "percentage" ? "Value (%)" : "Amount (₹)" }), _jsxs("div", { className: "relative", children: [chargeType === "flat" ? (_jsx("span", { className: "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted", children: "\u20B9" })) : null, _jsx("input", { className: `w-full rounded-lg border border-border bg-card py-2 text-body text-primary ${chargeType === "flat" ? "pl-8 pr-3" : "px-3 pr-8"}`, inputMode: "decimal", value: chargeValue, onChange: (e) => setChargeValue(e.target.value) }), chargeType === "percentage" ? (_jsx("span", { className: "pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted", children: "%" })) : null] })] }), _jsxs("div", { children: [_jsx("span", { className: "mb-2 block text-label text-muted", children: "Applies to" }), _jsx("div", { className: "flex flex-wrap gap-2", children: ["all", "dine_in", "takeaway", "delivery"].map((a) => (_jsx(Button, { type: "button", size: "sm", variant: appliesTo === a ? "primary" : "secondary", onClick: () => setAppliesTo(a), children: appliesLabel(a) }, a))) })] }), _jsxs("div", { className: "flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Taxable" }), _jsx(Toggle, { checked: isTaxable, onChange: setIsTaxable, "aria-label": "Taxable charge" })] }), isTaxable ? (_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Tax group" }), _jsxs("select", { className: "w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary", value: taxGroupId, onChange: (e) => setTaxGroupId(e.target.value), children: [_jsx("option", { value: "", children: "Select\u2026" }), (taxGroupsQuery.data ?? []).map((g) => (_jsxs("option", { value: g.id, children: [g.name, " (", g.totalRate, "%)"] }, g.id)))] })] })) : null, _jsxs("div", { className: "flex justify-end gap-2 pt-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: closePanel, children: "Cancel" }), _jsx(Button, { type: "button", onClick: submit, loading: busy, children: editing ? "Save" : "Create" })] })] }) })] }));
}
