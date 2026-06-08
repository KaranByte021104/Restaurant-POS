import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { RECIPE_MARGIN_PCT_HIGH, RECIPE_MARGIN_PCT_LOW } from "../../constants/inventory";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
function marginPctClass(pct) {
    if (pct == null || Number.isNaN(pct))
        return "text-muted";
    if (pct >= RECIPE_MARGIN_PCT_HIGH)
        return "text-success";
    if (pct >= RECIPE_MARGIN_PCT_LOW)
        return "text-warning";
    return "text-danger";
}
const COST_COLS = "minmax(140px,1.4fr) minmax(100px,1fr) 100px 100px 100px 88px 88px";
const BOM_COLS = "minmax(160px,1.4fr) 120px 80px 44px";
export function InventoryRecipeCostingPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const [searchParams] = useSearchParams();
    const itemFromUrl = searchParams.get("item")?.trim() ?? "";
    const [menuItemId, setMenuItemId] = useState(itemFromUrl);
    const startEditingRecipe = (id) => {
        setMenuItemId(id);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };
    const [lines, setLines] = useState([]);
    useEffect(() => {
        if (itemFromUrl)
            setMenuItemId(itemFromUrl);
    }, [itemFromUrl]);
    useEffect(() => {
        if (!menuItemId)
            setLines([]);
    }, [menuItemId]);
    const menuItemsQuery = useQuery({
        queryKey: outletId ? queryKeys.menu.items(outletId) : ["menu", "items", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/items");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const inventoryQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.items(outletId) : ["inventory", "items", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/items");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const bomQuery = useQuery({
        queryKey: menuItemId ? queryKeys.inventory.recipeBom(menuItemId) : ["inventory", "recipeBom", "none"],
        queryFn: async () => {
            const res = await api.get(`/inventory/recipe-bom/${menuItemId}`);
            return res.data;
        },
        enabled: Boolean(menuItemId && outletId),
    });
    useEffect(() => {
        if (!bomQuery.data) {
            setLines([]);
            return;
        }
        setLines(bomQuery.data.map((r) => ({
            inventoryItemId: r.inventoryItemId,
            quantityPerServing: r.quantityPerServing,
            unit: r.unit,
        })));
    }, [bomQuery.data]);
    const costingQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.recipeCostingReport(outletId) : ["inventory", "recipeCosting", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/recipe-costing");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const itemById = useMemo(() => {
        const m = new Map();
        for (const it of inventoryQuery.data ?? []) {
            m.set(it.id, { name: it.name, unit: it.unit });
        }
        return m;
    }, [inventoryQuery.data]);
    const saveMutation = useMutation({
        mutationFn: async () => {
            await api.post("/inventory/recipe-bom", {
                menuItemId,
                lines: lines.map((l) => ({
                    inventoryItemId: l.inventoryItemId,
                    quantityPerServing: l.quantityPerServing,
                    unit: l.unit,
                })),
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.recipeBom(menuItemId) });
            if (outletId)
                void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.recipeCostingReport(outletId) });
            emitToast("Recipe saved", "info");
        },
    });
    const exportCsv = () => {
        const rows = costingQuery.data ?? [];
        const header = ["Item", "Category", "Selling price", "Ingredient cost", "Gross margin (₹)", "Margin %"];
        const linesCsv = rows.map((r) => [
            JSON.stringify(r.name),
            JSON.stringify(r.category ?? ""),
            r.sellingPrice,
            r.computedCost,
            r.grossMarginRupee,
            r.grossMarginPercent ?? "",
        ].join(","));
        const blob = new Blob([[header.join(","), ...linesCsv].join("\n")], { type: "text/csv;charset=utf-8" });
        downloadFile(blob, `recipe-costing-${new Date().toISOString().slice(0, 10)}.csv`);
    };
    return (_jsxs("div", { className: "space-y-10", children: [_jsxs("section", { children: [_jsx("h2", { className: "mb-3 text-body font-semibold text-primary", children: "Bill of materials" }), _jsx("p", { className: "mb-4 text-body text-muted", children: "Select a menu item, add ingredients per serving, then save." }), _jsxs("label", { className: "mb-4 flex max-w-xl flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Menu item" }), _jsxs("select", { className: "h-9 rounded-lg border border-border bg-card px-3 text-body", value: menuItemId, onChange: (e) => setMenuItemId(e.target.value), children: [_jsx("option", { value: "", children: "Choose\u2026" }), (menuItemsQuery.data ?? []).map((m) => (_jsx("option", { value: m.id, children: m.name }, m.id)))] })] }), !menuItemId ? (_jsx("p", { className: "text-body text-muted", children: "Select a menu item to edit its recipe." })) : bomQuery.isLoading ? (_jsx(Spinner, {})) : lines.length === 0 ? (_jsxs("div", { className: "rounded-xl border border-dashed border-border bg-surface/50 px-6 py-10 text-center text-body text-muted", children: [_jsx("p", { children: "No ingredients yet." }), _jsx(Button, { type: "button", className: "mt-4", variant: "secondary", onClick: () => setLines([{ inventoryItemId: "", quantityPerServing: 1, unit: "pcs" }]), children: "Add ingredients" })] })) : (_jsxs("div", { className: "space-y-3", children: [_jsxs(Table, { columnTemplate: BOM_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Ingredient" }), _jsx(TableCell, { children: "Qty / serving" }), _jsx(TableCell, { children: "Unit" }), _jsx(TableCell, { children: "\u00A0" })] }), lines.map((line, idx) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: _jsxs("select", { className: "h-9 w-full rounded-lg border border-border bg-card px-2 text-body", value: line.inventoryItemId, onChange: (e) => {
                                                        const id = e.target.value;
                                                        const u = itemById.get(id)?.unit ?? line.unit;
                                                        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, inventoryItemId: id, unit: u } : l)));
                                                    }, children: [_jsx("option", { value: "", children: "Select\u2026" }), (inventoryQuery.data ?? []).map((it) => (_jsx("option", { value: it.id, children: it.name }, it.id)))] }) }), _jsx(TableCell, { children: _jsx(Input, { type: "number", min: 0, step: "0.0001", value: line.quantityPerServing, onChange: (e) => {
                                                        const v = Number(e.target.value);
                                                        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, quantityPerServing: v } : l)));
                                                    } }) }), _jsx(TableCell, { className: "text-muted", children: line.unit || "—" }), _jsx(TableCell, { children: _jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-danger/10 hover:text-danger", "aria-label": "Remove row", onClick: () => setLines((prev) => prev.filter((_, i) => i !== idx)), children: _jsx(Trash2, { className: "h-4 w-4", strokeWidth: 1.75 }) }) })] }, idx)))] }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsxs(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => setLines((prev) => [...prev, { inventoryItemId: "", quantityPerServing: 1, unit: "pcs" }]), children: [_jsx(Plus, { className: "mr-1 h-4 w-4", strokeWidth: 1.75, "aria-hidden": true }), "Add row"] }), _jsx(Button, { type: "button", loading: saveMutation.isPending, disabled: lines.some((l) => !l.inventoryItemId || !(l.quantityPerServing > 0)), onClick: () => {
                                            if (!menuItemId)
                                                return;
                                            saveMutation.mutate();
                                        }, children: "Save recipe" })] }), saveMutation.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(saveMutation.error) })) : null] }))] }), _jsxs("section", { children: [_jsxs("div", { className: "mb-3 flex flex-wrap items-center justify-between gap-2", children: [_jsx("h2", { className: "text-body font-semibold text-primary", children: "Profitability" }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: exportCsv, disabled: !costingQuery.data?.length, children: "Export CSV" })] }), costingQuery.isLoading ? (_jsx(Spinner, {})) : costingQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(costingQuery.error) })) : (_jsxs(Table, { columnTemplate: COST_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Item" }), _jsx(TableCell, { children: "Category" }), _jsx(TableCell, { className: "text-right", children: "Selling" }), _jsx(TableCell, { className: "text-right", children: "Ingredient cost" }), _jsx(TableCell, { className: "text-right", children: "Margin \u20B9" }), _jsx(TableCell, { className: "text-right", children: "Margin %" }), _jsx(TableCell, { className: "text-right", children: "Action" })] }), (costingQuery.data ?? []).length === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { className: "py-8 text-center text-muted", style: { gridColumn: "1 / -1" }, children: "No recipes with BOM yet." }) })) : ((costingQuery.data ?? []).map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "font-medium", children: r.name }), _jsx(TableCell, { className: "text-muted", children: r.category ?? "—" }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.sellingPrice) }), _jsx(TableCell, { className: "text-right tabular-nums text-muted", children: formatCurrency(r.computedCost) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.grossMarginRupee) }), _jsx(TableCell, { className: cn("text-right tabular-nums font-medium", marginPctClass(r.grossMarginPercent)), children: r.grossMarginPercent != null ? `${r.grossMarginPercent.toFixed(1)}%` : "—" }), _jsx(TableCell, { className: "text-right", children: _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => startEditingRecipe(r.menuItemId), children: "Edit" }) })] }, r.menuItemId))))] }))] })] }));
}
