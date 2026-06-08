import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { FloorPlanEditorCanvas, FLOOR_GRID_UNIT_PX } from "../../components/tables/FloorPlanEditorCanvas";
import { TableFormSlideOver } from "../../components/tables/TableFormSlideOver";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Table, TableCell, TableRow as GridRow } from "../../components/ui/Table";
import { TABLE_STATUS_STYLES } from "../../constants/tableStatus";
import { useTablesRealtime } from "../../hooks/useTablesRealtime";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { cn } from "../../lib/cn";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
function collectTableNamesFromCache(queryClient, outletId) {
    const cached = queryClient.getQueryData(queryKeys.tables(outletId));
    return (cached ?? []).map((t) => t.tableName);
}
const LIST_COLS = "minmax(120px,1.2fr) minmax(90px,0.9fr) 72px 100px 120px 100px 140px";
export function TablesSettingsPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageOutlets");
    const [tab, setTab] = useState("list");
    const tabRef = useRef(tab);
    tabRef.current = tab;
    const [draftPositions, setDraftPositions] = useState({});
    const draftRef = useRef(draftPositions);
    draftRef.current = draftPositions;
    const [externalBanner, setExternalBanner] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [bulkOpen, setBulkOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const tablesQuery = useQuery({
        queryKey: outletId ? queryKeys.tables(outletId) : ["tables", "none"],
        queryFn: async () => {
            const res = await api.get("/tables");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const sectionsQuery = useQuery({
        queryKey: outletId ? [...queryKeys.tables(outletId), "sections"] : ["tables", "sections", "none"],
        queryFn: async () => {
            const res = await api.get("/tables/sections");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const sectionSuggestions = useMemo(() => {
        const fromApi = sectionsQuery.data ?? [];
        const fromTables = [...new Set((tablesQuery.data ?? []).map((t) => t.section).filter(Boolean))];
        return [...new Set([...fromApi, ...fromTables])].sort();
    }, [sectionsQuery.data, tablesQuery.data]);
    const hasUnsavedLayout = useMemo(() => {
        const data = tablesQuery.data;
        if (!data?.length)
            return false;
        return data.some((t) => {
            const d = draftPositions[t.id];
            if (!d)
                return false;
            return Math.abs(d.posX - t.posX) > 0.001 || Math.abs(d.posY - t.posY) > 0.001;
        });
    }, [tablesQuery.data, draftPositions]);
    useTablesRealtime(outletId ?? undefined, {
        onExternalFloorPlan: () => {
            if (tabRef.current !== "editor")
                return;
            const data = queryClient.getQueryData(queryKeys.tables(outletId));
            if (!data?.length)
                return;
            const draft = draftRef.current;
            const conflict = data.some((t) => {
                const d = draft[t.id];
                return d && (Math.abs(d.posX - t.posX) > 0.001 || Math.abs(d.posY - t.posY) > 0.001);
            });
            if (conflict)
                setExternalBanner(true);
        },
    });
    useEffect(() => {
        const data = tablesQuery.data;
        if (!data?.length)
            return;
        if (!hasUnsavedLayout) {
            setDraftPositions(Object.fromEntries(data.map((t) => [t.id, { posX: t.posX, posY: t.posY }])));
        }
    }, [tablesQuery.data, hasUnsavedLayout]);
    const repositionMut = useMutation({
        mutationFn: async (positions) => {
            await api.post("/tables/reposition", { positions });
        },
        onSuccess: () => {
            setExternalBanner(false);
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
        },
    });
    const deleteMut = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/tables/${id}`);
        },
        onSuccess: () => {
            setDeleteTarget(null);
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
        },
    });
    const handleDragEnd = (e) => {
        const { active, delta } = e;
        const id = String(active.id);
        setDraftPositions((prev) => {
            const base = prev[id] ?? { posX: 0, posY: 0 };
            const g = FLOOR_GRID_UNIT_PX;
            return {
                ...prev,
                [id]: {
                    posX: Math.round((base.posX + delta.x / g) * 100) / 100,
                    posY: Math.round((base.posY + delta.y / g) * 100) / 100,
                },
            };
        });
    };
    const discardLayout = () => {
        const data = tablesQuery.data ?? [];
        setDraftPositions(Object.fromEntries(data.map((t) => [t.id, { posX: t.posX, posY: t.posY }])));
        setExternalBanner(false);
    };
    const reloadLayoutFromServer = () => {
        const data = queryClient.getQueryData(queryKeys.tables(outletId));
        if (data?.length) {
            setDraftPositions(Object.fromEntries(data.map((t) => [t.id, { posX: t.posX, posY: t.posY }])));
        }
        setExternalBanner(false);
    };
    const saveLayout = () => {
        const data = tablesQuery.data ?? [];
        const positions = data.map((t) => {
            const d = draftPositions[t.id] ?? { posX: t.posX, posY: t.posY };
            return { id: t.id, posX: d.posX, posY: d.posY };
        });
        repositionMut.mutate(positions);
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Outlet required." });
    }
    const tables = tablesQuery.data ?? [];
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Tables" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Configure dining tables and the floor plan layout." })] }), _jsxs("div", { className: "inline-flex rounded-lg border border-border p-0.5", children: [_jsx("button", { type: "button", onClick: () => setTab("list"), className: cn("rounded-md px-4 py-2 text-body font-medium", tab === "list" ? "bg-accent text-white" : "text-muted hover:text-primary"), children: "List view" }), _jsx("button", { type: "button", onClick: () => setTab("editor"), className: cn("rounded-md px-4 py-2 text-body font-medium", tab === "editor" ? "bg-accent text-white" : "text-muted hover:text-primary"), children: "Floor plan editor" })] }), tab === "editor" && externalBanner ? (_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-body text-amber-950", children: [_jsx("span", { children: "The layout was updated on another device." }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: reloadLayoutFromServer, children: "Reload layout" })] })) : null, tab === "list" ? (_jsxs(_Fragment, { children: [canManage ? (_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", onClick: () => {
                                    setEditing(null);
                                    setFormOpen(true);
                                }, children: "Add table" }), _jsx(Button, { type: "button", variant: "secondary", onClick: () => setBulkOpen(true), children: "Bulk add" })] })) : null, tablesQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading\u2026" })) : tables.length === 0 ? (_jsx("p", { className: "text-body text-muted", children: "No tables yet." })) : (_jsxs(Table, { columnTemplate: LIST_COLS, children: [_jsxs(GridRow, { header: true, children: [_jsx(TableCell, { children: "Table" }), _jsx(TableCell, { children: "Section" }), _jsx(TableCell, { children: "Capacity" }), _jsx(TableCell, { children: "Shape" }), _jsx(TableCell, { children: "Status" }), _jsx(TableCell, { children: "Position" }), _jsx(TableCell, { children: "Actions" })] }), tables.map((t) => {
                                const st = TABLE_STATUS_STYLES[t.status];
                                return (_jsxs(GridRow, { children: [_jsx(TableCell, { className: "font-medium", children: t.tableName }), _jsx(TableCell, { className: "text-muted", children: t.section ?? "—" }), _jsx(TableCell, { children: t.capacity }), _jsx(TableCell, { className: "capitalize", children: t.shape }), _jsx(TableCell, { children: _jsx("span", { className: cn("inline-flex rounded-md px-2 py-0.5 text-label font-medium", st.badge), children: st.label }) }), _jsxs(TableCell, { className: "font-mono text-label text-muted", children: [t.posX, ", ", t.posY] }), _jsx(TableCell, { children: canManage ? (_jsxs("div", { className: "flex flex-wrap gap-1", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => {
                                                            setEditing(t);
                                                            setFormOpen(true);
                                                        }, children: "Edit" }), _jsx(Button, { type: "button", size: "sm", variant: "destructive", onClick: () => setDeleteTarget(t), children: "Delete" })] })) : (_jsx("span", { className: "text-label text-muted", children: "\u2014" })) })] }, t.id));
                            })] }))] })) : (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Button, { type: "button", onClick: saveLayout, disabled: !hasUnsavedLayout, loading: repositionMut.isPending, children: "Save layout" }), _jsx(Button, { type: "button", variant: "secondary", onClick: discardLayout, disabled: !hasUnsavedLayout, children: "Discard" }), repositionMut.isError ? (_jsx("span", { className: "text-body text-danger", children: getApiErrorMessage(repositionMut.error) })) : null] }), tables.length === 0 ? (_jsx("p", { className: "text-body text-muted", children: "Add tables in List view first." })) : (_jsx(FloorPlanEditorCanvas, { tables: tables, draftPositions: draftPositions, onDragEnd: handleDragEnd }))] })), canManage ? (_jsx(TableFormSlideOver, { isOpen: formOpen, onClose: () => {
                    setFormOpen(false);
                    setEditing(null);
                }, outletId: outletId, editing: editing, sectionSuggestions: sectionSuggestions })) : null, bulkOpen && canManage ? (_jsx(BulkAddModal, { outletId: outletId, existingTableNames: tables.map((t) => t.tableName), onClose: () => setBulkOpen(false), onDone: () => setBulkOpen(false) })) : null, deleteTarget ? (_jsx(Modal, { open: true, title: "Delete table?", dismissible: true, onClose: () => setDeleteTarget(null), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setDeleteTarget(null), children: "Cancel" }), _jsx(Button, { type: "button", variant: "destructive", loading: deleteMut.isPending, onClick: () => deleteMut.mutate(deleteTarget.id), children: "Delete" })] }), children: _jsxs("p", { className: "text-body text-muted", children: ["Remove ", deleteTarget.tableName, "? This cannot be undone."] }) })) : null] }));
}
/** Pick `Table 1`, `Table 2`, … names that are not already used in the outlet (or in this batch). */
function allocateSequentialTableNames(count, existingNames) {
    const used = new Set(existingNames.map((n) => n.trim()).filter(Boolean));
    const out = [];
    let k = 1;
    while (out.length < count) {
        const candidate = `Table ${k}`;
        if (!used.has(candidate)) {
            out.push(candidate);
            used.add(candidate);
        }
        k += 1;
        if (k > 500_000) {
            throw new Error("Could not find enough free table names.");
        }
    }
    return out;
}
function BulkAddModal({ outletId, existingTableNames, onClose, onDone, }) {
    const queryClient = useQueryClient();
    const [count, setCount] = useState("5");
    const [section, setSection] = useState("");
    const [error, setError] = useState(null);
    const mut = useMutation({
        mutationFn: async () => {
            const n = Number.parseInt(count, 10);
            if (Number.isNaN(n) || n < 1 || n > 200)
                throw new Error("Enter a number between 1 and 200.");
            const sec = section.trim() || null;
            const fromCache = collectTableNamesFromCache(queryClient, outletId);
            const mergedNames = [...new Set([...existingTableNames, ...fromCache].map((x) => x.trim()).filter(Boolean))];
            const names = allocateSequentialTableNames(n, mergedNames);
            const tables = names.map((tableName, i) => ({
                tableName,
                section: sec,
                capacity: 4,
                posX: (i % 8) * 2,
                posY: Math.floor(i / 8) * 2,
                shape: "rectangle",
                sortOrder: i,
            }));
            await api.post("/tables/bulk-create", { tables });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
            onDone();
        },
        onError: (e) => setError(getApiErrorMessage(e)),
    });
    return (_jsxs(Modal, { open: true, title: "Bulk add tables", onClose: onClose, footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, disabled: mut.isPending, children: "Cancel" }), _jsx(Button, { type: "button", loading: mut.isPending, onClick: () => mut.mutate(), children: "Create" })] }), children: [error ? _jsx("p", { className: "text-body text-danger", children: error }) : null, _jsxs("div", { className: "mt-2 space-y-3", children: [_jsx(Input, { label: "How many tables?", type: "number", min: 1, max: 200, value: count, onChange: (e) => setCount(e.target.value) }), _jsx(Input, { label: "Section (optional)", value: section, onChange: (e) => setSection(e.target.value), placeholder: "e.g. Indoor" }), _jsxs("p", { className: "text-label text-muted", children: ["Names use the next free ", _jsx("span", { className: "font-mono", children: "Table N" }), " sequence (skips numbers already in use). Adjust names in the list after creation."] })] })] }));
}
