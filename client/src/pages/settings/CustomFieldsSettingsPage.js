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
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(0,1.4fr) 100px 88px 120px 88px 100px";
function appliesLabel(a) {
    if (a === "all")
        return "All";
    if (a === "dine_in")
        return "Dine-In";
    if (a === "takeaway")
        return "Takeaway";
    return "Delivery";
}
function typeLabel(t) {
    return t.charAt(0).toUpperCase() + t.slice(1);
}
export function CustomFieldsSettingsPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageMenu");
    const [panelOpen, setPanelOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [fieldName, setFieldName] = useState("");
    const [fieldType, setFieldType] = useState("text");
    const [optionRows, setOptionRows] = useState(["", ""]);
    const [isRequired, setIsRequired] = useState(false);
    const [appliesTo, setAppliesTo] = useState("all");
    const listQuery = useQuery({
        queryKey: outletId ? queryKeys.settings.customFields(outletId) : ["customFields", "none"],
        queryFn: async () => {
            const res = await api.get("/settings/custom-fields");
            return res.data;
        },
        enabled: Boolean(outletId && canManage),
    });
    const invalidate = async () => {
        if (outletId) {
            await queryClient.invalidateQueries({ queryKey: queryKeys.settings.customFields(outletId) });
        }
    };
    const createMutation = useMutation({
        mutationFn: async (body) => {
            const res = await api.post("/settings/custom-fields", body);
            return res.data;
        },
        onSuccess: async () => {
            await invalidate();
            emitToast("Custom field saved.", "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const patchMutation = useMutation({
        mutationFn: async (p) => {
            const res = await api.patch(`/settings/custom-fields/${p.id}`, p.body);
            return res.data;
        },
        onSuccess: async () => {
            await invalidate();
            emitToast("Custom field updated.", "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const toggleMutation = useMutation({
        mutationFn: async (p) => {
            await api.patch(`/settings/custom-fields/${p.id}`, { isActive: p.isActive });
        },
        onMutate: async ({ id, isActive }) => {
            if (!outletId)
                return;
            await queryClient.cancelQueries({ queryKey: queryKeys.settings.customFields(outletId) });
            const prev = queryClient.getQueryData(queryKeys.settings.customFields(outletId));
            queryClient.setQueryData(queryKeys.settings.customFields(outletId), (old) => (old ?? []).map((r) => (r.id === id ? { ...r, isActive } : r)));
            return { prev };
        },
        onError: (e, _p, ctx) => {
            if (outletId && ctx?.prev) {
                queryClient.setQueryData(queryKeys.settings.customFields(outletId), ctx.prev);
            }
            emitToast(getApiErrorMessage(e));
        },
        onSettled: () => void invalidate(),
    });
    const closePanel = () => {
        setPanelOpen(false);
        setEditing(null);
        setFieldName("");
        setFieldType("text");
        setOptionRows(["", ""]);
        setIsRequired(false);
        setAppliesTo("all");
    };
    const openCreate = () => {
        setEditing(null);
        setFieldName("");
        setFieldType("text");
        setOptionRows(["", ""]);
        setIsRequired(false);
        setAppliesTo("all");
        setPanelOpen(true);
    };
    const openEdit = (row) => {
        setEditing(row);
        setFieldName(row.fieldName);
        setFieldType(row.fieldType);
        setIsRequired(row.isRequired);
        setAppliesTo(row.appliesTo);
        if (row.fieldType === "select" && Array.isArray(row.options) && row.options.length >= 2) {
            setOptionRows(row.options.map((x) => String(x)));
        }
        else {
            setOptionRows(["", ""]);
        }
        setPanelOpen(true);
    };
    const submit = () => {
        if (!fieldName.trim()) {
            emitToast("Enter a field name.", "info");
            return;
        }
        let options;
        if (fieldType === "select") {
            options = optionRows.map((s) => s.trim()).filter(Boolean);
            if (options.length < 2) {
                emitToast("Select fields need at least two options.", "info");
                return;
            }
        }
        const body = {
            fieldName: fieldName.trim(),
            fieldType,
            isRequired,
            appliesTo,
        };
        if (fieldType === "select")
            body.options = options;
        if (editing) {
            patchMutation.mutate({ id: editing.id, body });
        }
        else {
            createMutation.mutate(body);
        }
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet." });
    }
    if (!canManage) {
        return _jsx("p", { className: "text-body text-muted", children: "You don't have permission." });
    }
    const rows = listQuery.data ?? [];
    const busy = createMutation.isPending || patchMutation.isPending;
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-xl font-semibold text-primary", children: "Custom fields" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Extra order details captured at the POS." })] }), _jsx(Button, { type: "button", onClick: openCreate, children: "Add custom field" })] }), listQuery.isLoading ? (_jsx("p", { className: "text-muted", children: "Loading\u2026" })) : listQuery.isError ? (_jsx("p", { className: "text-danger", children: "Could not load fields." })) : (_jsxs(Table, { columnTemplate: COLS, className: "text-body", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Field name" }), _jsx(TableCell, { children: "Type" }), _jsx(TableCell, { children: "Required" }), _jsx(TableCell, { children: "Applies to" }), _jsx(TableCell, { children: "Active" }), _jsx(TableCell, { className: "text-right", children: "Actions" })] }), rows.map((f) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "font-medium text-primary", children: f.fieldName }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: typeLabel(f.fieldType) }) }), _jsx(TableCell, { children: f.isRequired ? _jsx(Badge, { variant: "warning", children: "Required" }) : _jsx("span", { className: "text-muted", children: "\u2014" }) }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: appliesLabel(f.appliesTo) }) }), _jsx(TableCell, { children: _jsx(Toggle, { checked: f.isActive, disabled: toggleMutation.isPending, "aria-label": `${f.fieldName} active`, onChange: (on) => toggleMutation.mutate({ id: f.id, isActive: on }) }) }), _jsx(TableCell, { className: "text-right", children: _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => openEdit(f), children: "Edit" }) })] }, f.id)))] })), _jsx(SlideOver, { isOpen: panelOpen, onClose: closePanel, title: editing ? "Edit field" : "Add custom field", children: _jsxs("div", { className: "space-y-4", children: [_jsx(Input, { label: "Field name", value: fieldName, onChange: (e) => setFieldName(e.target.value) }), _jsxs("div", { children: [_jsx("span", { className: "mb-2 block text-label text-muted", children: "Field type" }), _jsx("div", { className: "flex flex-wrap gap-2", children: ["text", "number", "boolean", "select"].map((t) => (_jsx(Button, { type: "button", size: "sm", variant: fieldType === t ? "primary" : "secondary", onClick: () => setFieldType(t), children: typeLabel(t) }, t))) })] }), fieldType === "select" ? (_jsxs("div", { className: "space-y-2", children: [_jsx("span", { className: "text-label text-muted", children: "Options (min 2)" }), optionRows.map((row, i) => (_jsxs("div", { className: "flex gap-2", children: [_jsx(Input, { value: row, onChange: (e) => setOptionRows((prev) => prev.map((x, j) => (j === i ? e.target.value : x))), placeholder: `Option ${i + 1}` }), optionRows.length > 2 ? (_jsx(Button, { type: "button", size: "sm", variant: "ghost", onClick: () => setOptionRows((prev) => prev.filter((_, j) => j !== i)), children: "Remove" })) : null] }, i))), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setOptionRows((p) => [...p, ""]), children: "Add option" })] })) : null, _jsxs("div", { className: "flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Required" }), _jsx(Toggle, { checked: isRequired, onChange: setIsRequired, "aria-label": "Required field" })] }), _jsxs("div", { children: [_jsx("span", { className: "mb-2 block text-label text-muted", children: "Applies to" }), _jsx("div", { className: "flex flex-wrap gap-2", children: ["all", "dine_in", "takeaway", "delivery"].map((a) => (_jsx(Button, { type: "button", size: "sm", variant: appliesTo === a ? "primary" : "secondary", onClick: () => setAppliesTo(a), children: appliesLabel(a) }, a))) })] }), _jsxs("div", { className: "flex justify-end gap-2 pt-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: closePanel, children: "Cancel" }), _jsx(Button, { type: "button", onClick: submit, loading: busy, children: editing ? "Save" : "Create" })] })] }) })] }));
}
