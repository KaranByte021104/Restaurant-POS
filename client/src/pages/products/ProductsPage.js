import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { useMemo, useState } from "react";
import { Boxes, Package } from "lucide-react";
import { ItemFormPanel } from "../../components/products/ItemFormPanel";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Toggle } from "../../components/ui/Toggle";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { descendantCategoryIds } from "../../lib/menuTree";
import { menuItemImageSrc } from "../../lib/menuImageSrc";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useMenuRealtime } from "../../hooks/useMenuRealtime";
const COLS = "40px minmax(180px,1.75fr) 100px minmax(100px,0.9fr) minmax(100px,0.9fr) 88px 72px 100px";
export function ProductsPage() {
    const outletId = useEffectiveOutletId();
    const merchantId = useAuthStore((s) => s.user?.merchant_id);
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageMenu");
    const [searchParams, setSearchParams] = useSearchParams();
    const taxGroupFilter = searchParams.get("taxGroup");
    const [search, setSearch] = useState("");
    const [topFilter, setTopFilter] = useState(null);
    const [panelOpen, setPanelOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    useMenuRealtime(outletId);
    const categoriesQuery = useQuery({
        queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/categories");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const itemsQuery = useQuery({
        queryKey: outletId ? queryKeys.menu.items(outletId) : ["menu", "items", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/items");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const taxGroupsQuery = useQuery({
        queryKey: outletId ? queryKeys.settings.taxGroups(outletId) : ["taxGroups", "none"],
        queryFn: async () => {
            const res = await api.get("/settings/taxes");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const recipeCostingQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.recipeCostingReport(outletId) : ["inventory", "recipeCosting", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/recipe-costing");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const categoryNameById = useMemo(() => {
        const map = new Map();
        const walk = (nodes) => {
            for (const n of nodes) {
                map.set(n.id, n.name);
                walk(n.children);
            }
        };
        walk(categoriesQuery.data ?? []);
        return map;
    }, [categoriesQuery.data]);
    const filteredItems = useMemo(() => {
        let rows = itemsQuery.data ?? [];
        const q = search.trim().toLowerCase();
        if (q)
            rows = rows.filter((r) => r.name.toLowerCase().includes(q));
        if (taxGroupFilter) {
            rows = rows.filter((r) => r.taxGroupId === taxGroupFilter);
        }
        if (topFilter && categoriesQuery.data) {
            const root = categoriesQuery.data.find((c) => c.id === topFilter);
            if (root) {
                const ids = descendantCategoryIds(root);
                rows = rows.filter((r) => ids.has(r.categoryId));
            }
        }
        return rows;
    }, [itemsQuery.data, search, topFilter, categoriesQuery.data, taxGroupFilter]);
    const taxGroupFilterName = useMemo(() => {
        if (!taxGroupFilter)
            return null;
        return taxGroupsQuery.data?.find((g) => g.id === taxGroupFilter)?.name ?? null;
    }, [taxGroupFilter, taxGroupsQuery.data]);
    const bomLinkedItemIds = useMemo(() => {
        return new Set((recipeCostingQuery.data ?? []).map((r) => r.menuItemId));
    }, [recipeCostingQuery.data]);
    const clearTaxGroupFilter = () => {
        const next = new URLSearchParams(searchParams);
        next.delete("taxGroup");
        setSearchParams(next, { replace: true });
    };
    const availabilityMutation = useMutation({
        mutationFn: async ({ id, isAvailable }) => {
            await api.patch(`/menu/items/${id}/availability`, { isAvailable });
        },
        onMutate: async ({ id, isAvailable }) => {
            if (!outletId)
                return;
            await queryClient.cancelQueries({ queryKey: queryKeys.menu.items(outletId) });
            const prev = queryClient.getQueryData(queryKeys.menu.items(outletId));
            queryClient.setQueryData(queryKeys.menu.items(outletId), (old) => (old ?? []).map((r) => (r.id === id ? { ...r, isAvailable } : r)));
            return { prev };
        },
        onError: (err, _v, ctx) => {
            if (outletId && ctx?.prev)
                queryClient.setQueryData(queryKeys.menu.items(outletId), ctx.prev);
            emitToast(getApiErrorMessage(err));
        },
        onSettled: () => {
            if (outletId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
        },
    });
    if (!outletId || !merchantId) {
        return (_jsx("div", { className: "rounded-xl border border-border bg-card p-4 text-body text-muted", children: "Select an outlet to manage products." }));
    }
    const roots = categoriesQuery.data ?? [];
    const loading = categoriesQuery.isLoading || itemsQuery.isLoading;
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Products" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Manage menu items, categories, and addons." })] }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Link, { to: "/app/products/categories", className: "inline-flex h-8 items-center justify-center rounded-lg border border-border bg-card px-3 text-label font-medium text-primary transition-colors hover:bg-surface", children: "Manage categories" }), _jsx(Link, { to: "/app/products/addons", className: "inline-flex h-8 items-center justify-center rounded-lg border border-border bg-card px-3 text-label font-medium text-primary transition-colors hover:bg-surface", children: "Manage addons" }), canManage ? (_jsx(Button, { type: "button", onClick: () => {
                                    setEditingId(null);
                                    setPanelOpen(true);
                                }, children: "Add product" })) : null] })] }), taxGroupFilter ? (_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-body text-primary", children: [_jsxs("p", { children: ["Showing items in tax group", taxGroupFilterName ? (_jsxs(_Fragment, { children: [" ", _jsx("span", { className: "font-semibold", children: taxGroupFilterName })] })) : null, "."] }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: clearTaxGroupFilter, children: "Clear tax filter" })] })) : null, _jsx("div", { className: "flex flex-col gap-4 sm:flex-row sm:items-center", children: _jsx(Input, { placeholder: "Search by name\u2026", value: search, onChange: (e) => setSearch(e.target.value), className: "max-w-md sm:flex-1" }) }), _jsxs("div", { className: "-mx-1 flex gap-2 overflow-x-auto pb-1", children: [_jsx("button", { type: "button", onClick: () => setTopFilter(null), className: `shrink-0 rounded-full border px-3 py-1.5 text-body font-medium transition-colors ${topFilter === null ? "border-accent bg-accent/15 text-accent" : "border-border bg-card text-primary"}`, children: "All" }), roots.map((c) => (_jsx("button", { type: "button", onClick: () => setTopFilter(c.id), className: `shrink-0 rounded-full border px-3 py-1.5 text-body font-medium transition-colors ${topFilter === c.id ? "border-accent bg-accent/15 text-accent" : "border-border bg-card text-primary"}`, children: c.name }, c.id)))] }), loading ? (_jsx("p", { className: "text-body text-muted", children: "Loading\u2026" })) : filteredItems.length === 0 ? (_jsxs("div", { className: "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-20 text-center", children: [_jsx(Package, { className: "h-14 w-14 text-muted/50", strokeWidth: 1.25, "aria-hidden": true }), _jsx("p", { className: "mt-4 text-heading font-medium text-primary", children: "No products yet" }), _jsx("p", { className: "mt-1 max-w-sm text-body text-muted", children: canManage ? "Add your first product or adjust filters." : "No items match the current filters." }), canManage ? (_jsx(Button, { type: "button", className: "mt-6", onClick: () => {
                            setEditingId(null);
                            setPanelOpen(true);
                        }, children: "Add product" })) : null] })) : (_jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsxs(TableCell, { className: "flex items-center justify-center", children: [_jsx("span", { className: "sr-only", children: "Select" }), _jsx("input", { type: "checkbox", disabled: true, className: "h-4 w-4 rounded border-border", "aria-label": "Bulk select (coming soon)" })] }), _jsx(TableCell, { children: "Item" }), _jsx(TableCell, { children: "Options" }), _jsx(TableCell, { children: "Tax" }), _jsx(TableCell, { children: "Category" }), _jsx(TableCell, { children: "Price" }), _jsx(TableCell, { children: "Sort" }), _jsx(TableCell, { children: "Actions" })] }), filteredItems.map((row) => {
                        const thumbSrc = menuItemImageSrc(row.imageUrl);
                        return (_jsxs(TableRow, { onClick: () => {
                                if (!canManage)
                                    return;
                                setEditingId(row.id);
                                setPanelOpen(true);
                            }, children: [_jsx(TableCell, { className: "flex items-center justify-center", onClick: (e) => e.stopPropagation(), children: _jsx("input", { type: "checkbox", disabled: true, className: "h-4 w-4 rounded border-border", "aria-label": "Select row" }) }), _jsx(TableCell, { className: "min-w-0", children: _jsxs("div", { className: "flex items-center gap-2.5", children: [thumbSrc ? (_jsx("img", { src: thumbSrc, alt: "", className: "h-10 w-10 shrink-0 rounded-md border border-border object-cover", loading: "lazy" })) : (_jsx("div", { className: "flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-surface text-[10px] text-muted", children: "\u2014" })), _jsxs("div", { className: "flex min-w-0 flex-1 items-center gap-1.5", children: [canManage ? (_jsx("button", { type: "button", className: "min-w-0 truncate text-left font-medium text-accent hover:underline", onClick: (e) => {
                                                            e.stopPropagation();
                                                            setEditingId(row.id);
                                                            setPanelOpen(true);
                                                        }, children: row.name })) : (_jsx("span", { className: "min-w-0 truncate font-medium text-primary", children: row.name })), bomLinkedItemIds.has(row.id) ? (_jsxs("span", { className: "inline-flex shrink-0 rounded-md bg-emerald-500/12 p-0.5 text-emerald-700 dark:text-emerald-400", title: "Linked to inventory", children: [_jsx(Boxes, { className: "h-3.5 w-3.5", strokeWidth: 2, "aria-hidden": true }), _jsx("span", { className: "sr-only", children: "Linked to inventory" })] })) : null] })] }) }), _jsx(TableCell, { className: "text-muted", children: row.variants.length ? `${row.variants.length}` : "—" }), _jsx(TableCell, { className: "truncate text-muted", title: row.taxGroup?.name ?? "", children: row.taxGroup?.name ?? "—" }), _jsx(TableCell, { className: "truncate text-muted", children: categoryNameById.get(row.categoryId) ?? "—" }), _jsxs(TableCell, { children: ["\u20B9", row.basePrice.toFixed(2)] }), _jsx(TableCell, { children: row.sortOrder }), _jsx(TableCell, { onClick: (e) => e.stopPropagation(), children: canManage ? (_jsx(Toggle, { checked: row.isAvailable, loading: availabilityMutation.isPending && availabilityMutation.variables?.id === row.id, onChange: (next) => availabilityMutation.mutate({ id: row.id, isAvailable: next }), "aria-label": `Availability for ${row.name}` })) : (_jsx("span", { className: "text-label text-muted", children: row.isAvailableNow ? "Yes" : "No" })) })] }, row.id));
                    })] })), canManage ? (_jsx(ItemFormPanel, { isOpen: panelOpen, onClose: () => {
                    setPanelOpen(false);
                    setEditingId(null);
                }, itemId: editingId, categories: roots, outletId: outletId, merchantId: merchantId })) : null] }));
}
