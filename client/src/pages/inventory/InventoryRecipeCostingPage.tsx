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
import { useAuthStore } from "../../stores/auth";
import type { RecipeBomLine, RecipeCostingRow } from "../../types/inventory";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type MenuItemRow = {
  id: string;
  name: string;
  basePrice: number;
};

type BomEditorLine = {
  inventoryItemId: string;
  quantityPerServing: number;
  unit: string;
};

function marginPctClass(pct: number | null) {
  if (pct == null || Number.isNaN(pct)) return "text-muted";
  if (pct >= RECIPE_MARGIN_PCT_HIGH) return "text-success";
  if (pct >= RECIPE_MARGIN_PCT_LOW) return "text-warning";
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
  const startEditingRecipe = (id: string) => {
    setMenuItemId(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const [lines, setLines] = useState<BomEditorLine[]>([]);

  useEffect(() => {
    if (itemFromUrl) setMenuItemId(itemFromUrl);
  }, [itemFromUrl]);

  useEffect(() => {
    if (!menuItemId) setLines([]);
  }, [menuItemId]);

  const menuItemsQuery = useQuery({
    queryKey: outletId ? queryKeys.menu.items(outletId) : ["menu", "items", "none"],
    queryFn: async () => {
      const res = await api.get<MenuItemRow[]>("/menu/items");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const inventoryQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.items(outletId) : ["inventory", "items", "none"],
    queryFn: async () => {
      const res = await api.get<Array<{ id: string; name: string; unit: string }>>("/inventory/items");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const bomQuery = useQuery({
    queryKey: menuItemId ? queryKeys.inventory.recipeBom(menuItemId) : ["inventory", "recipeBom", "none"],
    queryFn: async () => {
      const res = await api.get<RecipeBomLine[]>(`/inventory/recipe-bom/${menuItemId}`);
      return res.data;
    },
    enabled: Boolean(menuItemId && outletId),
  });

  useEffect(() => {
    if (!bomQuery.data) {
      setLines([]);
      return;
    }
    setLines(
      bomQuery.data.map((r) => ({
        inventoryItemId: r.inventoryItemId,
        quantityPerServing: r.quantityPerServing,
        unit: r.unit,
      })),
    );
  }, [bomQuery.data]);

  const costingQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.recipeCostingReport(outletId) : ["inventory", "recipeCosting", "none"],
    queryFn: async () => {
      const res = await api.get<RecipeCostingRow[]>("/inventory/recipe-costing");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const itemById = useMemo(() => {
    const m = new Map<string, { name: string; unit: string }>();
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
      if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.recipeCostingReport(outletId) });
      emitToast("Recipe saved", "info");
    },
  });

  const exportCsv = () => {
    const rows = costingQuery.data ?? [];
    const header = ["Item", "Category", "Selling price", "Ingredient cost", "Gross margin (₹)", "Margin %"];
    const linesCsv = rows.map((r) =>
      [
        JSON.stringify(r.name),
        JSON.stringify(r.category ?? ""),
        r.sellingPrice,
        r.computedCost,
        r.grossMarginRupee,
        r.grossMarginPercent ?? "",
      ].join(","),
    );
    const blob = new Blob([[header.join(","), ...linesCsv].join("\n")], { type: "text/csv;charset=utf-8" });
    downloadFile(blob, `recipe-costing-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-10">
      <section>
        <h2 className="mb-3 text-body font-semibold text-primary">Bill of materials</h2>
        <p className="mb-4 text-body text-muted">Select a menu item, add ingredients per serving, then save.</p>
        <label className="mb-4 flex max-w-xl flex-col gap-1">
          <span className="text-label uppercase tracking-wide text-muted">Menu item</span>
          <select
            className="h-9 rounded-lg border border-border bg-card px-3 text-body"
            value={menuItemId}
            onChange={(e) => setMenuItemId(e.target.value)}
          >
            <option value="">Choose…</option>
            {(menuItemsQuery.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        {!menuItemId ? (
          <p className="text-body text-muted">Select a menu item to edit its recipe.</p>
        ) : bomQuery.isLoading ? (
          <Spinner />
        ) : lines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface/50 px-6 py-10 text-center text-body text-muted">
            <p>No ingredients yet.</p>
            <Button
              type="button"
              className="mt-4"
              variant="secondary"
              onClick={() => setLines([{ inventoryItemId: "", quantityPerServing: 1, unit: "pcs" }])}
            >
              Add ingredients
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <Table columnTemplate={BOM_COLS}>
              <TableRow header>
                <TableCell>Ingredient</TableCell>
                <TableCell>Qty / serving</TableCell>
                <TableCell>Unit</TableCell>
                <TableCell>&nbsp;</TableCell>
              </TableRow>
              {lines.map((line, idx) => (
                <TableRow key={idx}>
                  <TableCell>
                    <select
                      className="h-9 w-full rounded-lg border border-border bg-card px-2 text-body"
                      value={line.inventoryItemId}
                      onChange={(e) => {
                        const id = e.target.value;
                        const u = itemById.get(id)?.unit ?? line.unit;
                        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, inventoryItemId: id, unit: u } : l)));
                      }}
                    >
                      <option value="">Select…</option>
                      {(inventoryQuery.data ?? []).map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min={0}
                      step="0.0001"
                      value={line.quantityPerServing}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, quantityPerServing: v } : l)));
                      }}
                    />
                  </TableCell>
                  <TableCell className="text-muted">{line.unit || "—"}</TableCell>
                  <TableCell>
                    <button
                      type="button"
                      className="rounded p-1 text-muted hover:bg-danger/10 hover:text-danger"
                      aria-label="Remove row"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setLines((prev) => [...prev, { inventoryItemId: "", quantityPerServing: 1, unit: "pcs" }])}
              >
                <Plus className="mr-1 h-4 w-4" strokeWidth={1.75} aria-hidden />
                Add row
              </Button>
              <Button
                type="button"
                loading={saveMutation.isPending}
                disabled={lines.some((l) => !l.inventoryItemId || !(l.quantityPerServing > 0))}
                onClick={() => {
                  if (!menuItemId) return;
                  saveMutation.mutate();
                }}
              >
                Save recipe
              </Button>
            </div>
            {saveMutation.isError ? (
              <p className="text-body text-danger">{getApiErrorMessage(saveMutation.error)}</p>
            ) : null}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-body font-semibold text-primary">Profitability</h2>
          <Button type="button" variant="secondary" size="sm" onClick={exportCsv} disabled={!costingQuery.data?.length}>
            Export CSV
          </Button>
        </div>
        {costingQuery.isLoading ? (
          <Spinner />
        ) : costingQuery.isError ? (
          <p className="text-body text-danger">{getApiErrorMessage(costingQuery.error)}</p>
        ) : (
          <Table columnTemplate={COST_COLS}>
            <TableRow header>
              <TableCell>Item</TableCell>
              <TableCell>Category</TableCell>
              <TableCell className="text-right">Selling</TableCell>
              <TableCell className="text-right">Ingredient cost</TableCell>
              <TableCell className="text-right">Margin ₹</TableCell>
              <TableCell className="text-right">Margin %</TableCell>
              <TableCell className="text-right">Action</TableCell>
            </TableRow>
            {(costingQuery.data ?? []).length === 0 ? (
              <TableRow>
                <TableCell className="py-8 text-center text-muted" style={{ gridColumn: "1 / -1" }}>
                  No recipes with BOM yet.
                </TableCell>
              </TableRow>
            ) : (
              (costingQuery.data ?? []).map((r) => (
                <TableRow key={r.menuItemId}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-muted">{r.category ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.sellingPrice)}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted">{formatCurrency(r.computedCost)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.grossMarginRupee)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums font-medium", marginPctClass(r.grossMarginPercent))}>
                    {r.grossMarginPercent != null ? `${r.grossMarginPercent.toFixed(1)}%` : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button type="button" size="sm" variant="secondary" onClick={() => startEditingRecipe(r.menuItemId)}>
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </Table>
        )}
      </section>
    </div>
  );
}
