import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { VALID_GST_SLABS } from "@pos/shared";
import { Button } from "../../components/ui/Button";
import { SlideOver } from "../../components/ui/SlideOver";
import { Badge } from "../../components/ui/Badge";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Toggle } from "../../components/ui/Toggle";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
function ratesForSlab(slab) {
    const half = slab / 2;
    return { cgstRate: half, sgstRate: half, igstRate: slab };
}
const COLS = "minmax(0,1.4fr) 88px 72px 72px 72px 100px 88px 100px 120px";
export function TaxesSettingsPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageMenu");
    const [panelOpen, setPanelOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [name, setName] = useState("");
    const [slab, setSlab] = useState(18);
    const [isInclusive, setIsInclusive] = useState(false);
    const [deleteErr, setDeleteErr] = useState({});
    const listQuery = useQuery({
        queryKey: outletId ? queryKeys.settings.taxGroups(outletId) : ["taxGroups", "none"],
        queryFn: async () => {
            const res = await api.get("/settings/taxes");
            return res.data;
        },
        enabled: Boolean(outletId && canManage),
    });
    const createMutation = useMutation({
        mutationFn: async (body) => {
            const res = await api.post("/settings/taxes", body);
            return res.data;
        },
        onSuccess: async () => {
            if (outletId) {
                await queryClient.invalidateQueries({ queryKey: queryKeys.settings.taxGroups(outletId) });
                await queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
            }
            emitToast("Tax group saved.", "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const patchMutation = useMutation({
        mutationFn: async (p) => {
            const res = await api.patch(`/settings/taxes/${p.id}`, p.body);
            return res.data;
        },
        onSuccess: async () => {
            if (outletId) {
                await queryClient.invalidateQueries({ queryKey: queryKeys.settings.taxGroups(outletId) });
                await queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
            }
            emitToast("Tax group updated.", "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/settings/taxes/${id}`);
        },
        onSuccess: async (_, id) => {
            setDeleteErr((s) => {
                const n = { ...s };
                delete n[id];
                return n;
            });
            if (outletId) {
                await queryClient.invalidateQueries({ queryKey: queryKeys.settings.taxGroups(outletId) });
                await queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
            }
            emitToast("Tax group deactivated.", "info");
        },
        onError: (e, id) => {
            const msg = getApiErrorMessage(e);
            setDeleteErr((s) => ({ ...s, [id]: msg }));
        },
    });
    const closePanel = () => {
        setPanelOpen(false);
        setEditing(null);
        setName("");
        setSlab(18);
        setIsInclusive(false);
    };
    const openCreate = () => {
        setEditing(null);
        setName("");
        setSlab(18);
        setIsInclusive(false);
        setPanelOpen(true);
    };
    const openEdit = (row) => {
        setEditing(row);
        setName(row.name);
        const match = VALID_GST_SLABS.find((s) => Math.abs(s - row.totalRate) < 0.01);
        setSlab(match ?? row.totalRate);
        setIsInclusive(row.isInclusive);
        setPanelOpen(true);
    };
    const derived = useMemo(() => ratesForSlab(slab), [slab]);
    const submit = () => {
        if (!name.trim()) {
            emitToast("Enter a name.", "info");
            return;
        }
        const body = {
            name: name.trim(),
            cgstRate: derived.cgstRate,
            sgstRate: derived.sgstRate,
            igstRate: derived.igstRate,
            isInclusive,
        };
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
        return _jsx("p", { className: "text-body text-muted", children: "You don't have permission to manage tax groups." });
    }
    const rows = listQuery.data ?? [];
    const busy = createMutation.isPending || patchMutation.isPending;
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-xl font-semibold text-primary", children: "Tax groups" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "GST slabs for menu pricing and billing." })] }), _jsx(Button, { type: "button", onClick: openCreate, children: "Add tax group" })] }), listQuery.isLoading ? (_jsx("p", { className: "text-muted", children: "Loading\u2026" })) : listQuery.isError ? (_jsx("p", { className: "text-danger", children: "Could not load tax groups." })) : (_jsxs(Table, { columnTemplate: COLS, className: "text-body", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Name" }), _jsx(TableCell, { children: "Total" }), _jsx(TableCell, { children: "CGST" }), _jsx(TableCell, { children: "SGST" }), _jsx(TableCell, { children: "IGST" }), _jsx(TableCell, { children: "Inclusive" }), _jsx(TableCell, { children: "Linked" }), _jsx(TableCell, { children: "Status" }), _jsx(TableCell, { className: "text-right", children: _jsx("span", { className: "sr-only", children: "Actions" }) })] }), rows.map((g) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "font-medium text-primary", children: g.name }), _jsxs(TableCell, { children: [g.totalRate, "%"] }), _jsxs(TableCell, { children: [g.cgstRate, "%"] }), _jsxs(TableCell, { children: [g.sgstRate, "%"] }), _jsxs(TableCell, { children: [g.igstRate, "%"] }), _jsx(TableCell, { children: g.isInclusive ? (_jsx(Badge, { variant: "neutral", children: "Inclusive" })) : (_jsx("span", { className: "text-muted", children: "\u2014" })) }), _jsx(TableCell, { children: g.linkedItemCount }), _jsx(TableCell, { children: _jsx(Badge, { variant: g.isActive ? "success" : "neutral", children: g.isActive ? "Active" : "Inactive" }) }), _jsx(TableCell, { className: "text-right", children: _jsxs("div", { className: "flex flex-col items-end gap-1", children: [_jsxs("div", { className: "flex flex-wrap justify-end gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => openEdit(g), children: "Edit" }), _jsx(Button, { type: "button", size: "sm", variant: "ghost", className: "text-danger", loading: deleteMutation.isPending && deleteMutation.variables === g.id, onClick: () => {
                                                        setDeleteErr((s) => {
                                                            const n = { ...s };
                                                            delete n[g.id];
                                                            return n;
                                                        });
                                                        deleteMutation.mutate(g.id);
                                                    }, children: "Delete" })] }), deleteErr[g.id] ? (_jsxs("p", { className: "max-w-[220px] text-left text-label text-danger", children: ["Cannot delete \u2014 reassign items first.", " ", _jsx(Link, { to: `/app/products?taxGroup=${encodeURIComponent(g.id)}`, className: "font-medium text-accent underline", children: "View items" })] })) : null] }) })] }, g.id)))] })), _jsxs(SlideOver, { isOpen: panelOpen, onClose: closePanel, title: editing ? "Edit tax group" : "Add tax group", children: [editing ? (_jsxs("p", { className: "mb-4 rounded-lg border border-border bg-surface/60 p-3 text-body text-primary", children: ["Used by ", _jsx("strong", { children: editing.linkedItemCount }), " active menu items \u2014 rate changes apply to future orders only."] })) : null, _jsxs("div", { className: "space-y-4", children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Name" }), _jsx("input", { className: "w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary", value: name, onChange: (e) => setName(e.target.value), placeholder: 'e.g. GST 18%' })] }), _jsxs("div", { children: [_jsx("span", { className: "mb-2 block text-label text-muted", children: "GST slab" }), _jsx("div", { className: "flex flex-wrap gap-2", children: VALID_GST_SLABS.map((s) => (_jsxs(Button, { type: "button", size: "sm", variant: slab === s ? "primary" : "secondary", onClick: () => setSlab(s), children: [s, "%"] }, s))) }), _jsxs("p", { className: "mt-3 rounded-lg border border-border bg-surface/40 p-3 text-label text-muted", children: ["CGST ", derived.cgstRate, "% + SGST ", derived.sgstRate, "% = ", slab, "% \u00B7 IGST ", derived.igstRate, "%"] })] }), _jsxs("div", { className: "flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2", children: [_jsxs("div", { children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Tax inclusive pricing" }), _jsx("p", { className: "text-label text-muted", children: "Prices already include tax. Tax will be back-calculated from the item price." })] }), _jsx(Toggle, { checked: isInclusive, onChange: setIsInclusive, "aria-label": "Tax inclusive pricing" })] }), _jsxs("div", { className: "flex justify-end gap-2 pt-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: closePanel, children: "Cancel" }), _jsx(Button, { type: "button", onClick: submit, loading: busy, children: editing ? "Save" : "Create" })] })] })] })] }));
}
