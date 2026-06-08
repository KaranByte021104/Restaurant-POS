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
import { descendantCategoryIds, type CategoryTreeNode } from "../../lib/menuTree";
import { menuItemImageSrc } from "../../lib/menuImageSrc";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useMenuRealtime } from "../../hooks/useMenuRealtime";

type MenuItemRow = {
  id: string;
  categoryId: string;
  name: string;
  imageUrl?: string | null;
  basePrice: number;
  sortOrder: number;
  isAvailable: boolean;
  isAvailableNow: boolean;
  /** Sprint 14 — for ?taxGroup= filter */
  taxGroupId?: string | null;
  taxGroup: { name: string; rate: number } | null;
  variants: Array<{ id: string; name: string; price: number }>;
};

type TaxGroupRow = { id: string; name: string };
type RecipeCostingLite = { menuItemId: string };

const COLS = "40px minmax(180px,1.75fr) 100px minmax(100px,0.9fr) minmax(100px,0.9fr) 88px 72px 100px";

export function ProductsPage() {
  const outletId = useEffectiveOutletId();
  const merchantId = useAuthStore((s) => s.user?.merchant_id);
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageMenu");
  const [searchParams, setSearchParams] = useSearchParams();
  const taxGroupFilter = searchParams.get("taxGroup");

  const [search, setSearch] = useState("");
  const [topFilter, setTopFilter] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  useMenuRealtime(outletId);

  const categoriesQuery = useQuery({
    queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
    queryFn: async () => {
      const res = await api.get<CategoryTreeNode[]>("/menu/categories");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const itemsQuery = useQuery({
    queryKey: outletId ? queryKeys.menu.items(outletId) : ["menu", "items", "none"],
    queryFn: async () => {
      const res = await api.get<MenuItemRow[]>("/menu/items");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const taxGroupsQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.taxGroups(outletId) : ["taxGroups", "none"],
    queryFn: async () => {
      const res = await api.get<TaxGroupRow[]>("/settings/taxes");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const recipeCostingQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.recipeCostingReport(outletId) : ["inventory", "recipeCosting", "none"],
    queryFn: async () => {
      const res = await api.get<RecipeCostingLite[]>("/inventory/recipe-costing");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    const walk = (nodes: CategoryTreeNode[]) => {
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
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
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
    if (!taxGroupFilter) return null;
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
    mutationFn: async ({ id, isAvailable }: { id: string; isAvailable: boolean }) => {
      await api.patch(`/menu/items/${id}/availability`, { isAvailable });
    },
    onMutate: async ({ id, isAvailable }) => {
      if (!outletId) return;
      await queryClient.cancelQueries({ queryKey: queryKeys.menu.items(outletId) });
      const prev = queryClient.getQueryData<MenuItemRow[]>(queryKeys.menu.items(outletId));
      queryClient.setQueryData<MenuItemRow[]>(queryKeys.menu.items(outletId), (old) =>
        (old ?? []).map((r) => (r.id === id ? { ...r, isAvailable } : r)),
      );
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (outletId && ctx?.prev) queryClient.setQueryData(queryKeys.menu.items(outletId), ctx.prev);
      emitToast(getApiErrorMessage(err));
    },
    onSettled: () => {
      if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
    },
  });

  if (!outletId || !merchantId) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 text-body text-muted">
        Select an outlet to manage products.
      </div>
    );
  }

  const roots = categoriesQuery.data ?? [];
  const loading = categoriesQuery.isLoading || itemsQuery.isLoading;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title font-semibold text-primary">Products</h1>
          <p className="mt-1 text-body text-muted">Manage menu items, categories, and addons.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/app/products/categories"
            className="inline-flex h-8 items-center justify-center rounded-lg border border-border bg-card px-3 text-label font-medium text-primary transition-colors hover:bg-surface"
          >
            Manage categories
          </Link>
          <Link
            to="/app/products/addons"
            className="inline-flex h-8 items-center justify-center rounded-lg border border-border bg-card px-3 text-label font-medium text-primary transition-colors hover:bg-surface"
          >
            Manage addons
          </Link>
          {canManage ? (
            <Button
              type="button"
              onClick={() => {
                setEditingId(null);
                setPanelOpen(true);
              }}
            >
              Add product
            </Button>
          ) : null}
        </div>
      </div>

      {taxGroupFilter ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-body text-primary">
          <p>
            Showing items in tax group
            {taxGroupFilterName ? (
              <>
                {" "}
                <span className="font-semibold">{taxGroupFilterName}</span>
              </>
            ) : null}
            .
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={clearTaxGroupFilter}>
            Clear tax filter
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Input
          placeholder="Search by name…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md sm:flex-1"
        />
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setTopFilter(null)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-body font-medium transition-colors ${
            topFilter === null ? "border-accent bg-accent/15 text-accent" : "border-border bg-card text-primary"
          }`}
        >
          All
        </button>
        {roots.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setTopFilter(c.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-body font-medium transition-colors ${
              topFilter === c.id ? "border-accent bg-accent/15 text-accent" : "border-border bg-card text-primary"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-body text-muted">Loading…</p>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-20 text-center">
          <Package className="h-14 w-14 text-muted/50" strokeWidth={1.25} aria-hidden />
          <p className="mt-4 text-heading font-medium text-primary">No products yet</p>
          <p className="mt-1 max-w-sm text-body text-muted">
            {canManage ? "Add your first product or adjust filters." : "No items match the current filters."}
          </p>
          {canManage ? (
            <Button
              type="button"
              className="mt-6"
              onClick={() => {
                setEditingId(null);
                setPanelOpen(true);
              }}
            >
              Add product
            </Button>
          ) : null}
        </div>
      ) : (
        <Table columnTemplate={COLS}>
          <TableRow header>
            <TableCell className="flex items-center justify-center">
              <span className="sr-only">Select</span>
              <input type="checkbox" disabled className="h-4 w-4 rounded border-border" aria-label="Bulk select (coming soon)" />
            </TableCell>
            <TableCell>Item</TableCell>
            <TableCell>Options</TableCell>
            <TableCell>Tax</TableCell>
            <TableCell>Category</TableCell>
            <TableCell>Price</TableCell>
            <TableCell>Sort</TableCell>
            <TableCell>Actions</TableCell>
          </TableRow>
          {filteredItems.map((row) => {
            const thumbSrc = menuItemImageSrc(row.imageUrl);
            return (
            <TableRow
              key={row.id}
              onClick={() => {
                if (!canManage) return;
                setEditingId(row.id);
                setPanelOpen(true);
              }}
            >
              <TableCell className="flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" disabled className="h-4 w-4 rounded border-border" aria-label="Select row" />
              </TableCell>
              <TableCell className="min-w-0">
                <div className="flex items-center gap-2.5">
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-md border border-border object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-surface text-[10px] text-muted">
                      —
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    {canManage ? (
                      <button
                        type="button"
                        className="min-w-0 truncate text-left font-medium text-accent hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingId(row.id);
                          setPanelOpen(true);
                        }}
                      >
                        {row.name}
                      </button>
                    ) : (
                      <span className="min-w-0 truncate font-medium text-primary">{row.name}</span>
                    )}
                    {bomLinkedItemIds.has(row.id) ? (
                      <span
                        className="inline-flex shrink-0 rounded-md bg-emerald-500/12 p-0.5 text-emerald-700 dark:text-emerald-400"
                        title="Linked to inventory"
                      >
                        <Boxes className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                        <span className="sr-only">Linked to inventory</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-muted">{row.variants.length ? `${row.variants.length}` : "—"}</TableCell>
              <TableCell className="truncate text-muted" title={row.taxGroup?.name ?? ""}>
                {row.taxGroup?.name ?? "—"}
              </TableCell>
              <TableCell className="truncate text-muted">{categoryNameById.get(row.categoryId) ?? "—"}</TableCell>
              <TableCell>₹{row.basePrice.toFixed(2)}</TableCell>
              <TableCell>{row.sortOrder}</TableCell>
              <TableCell onClick={(e) => e.stopPropagation()}>
                {canManage ? (
                  <Toggle
                    checked={row.isAvailable}
                    loading={availabilityMutation.isPending && availabilityMutation.variables?.id === row.id}
                    onChange={(next) => availabilityMutation.mutate({ id: row.id, isAvailable: next })}
                    aria-label={`Availability for ${row.name}`}
                  />
                ) : (
                  <span className="text-label text-muted">{row.isAvailableNow ? "Yes" : "No"}</span>
                )}
              </TableCell>
            </TableRow>
            );
          })}
        </Table>
      )}

      {canManage ? (
        <ItemFormPanel
          isOpen={panelOpen}
          onClose={() => {
            setPanelOpen(false);
            setEditingId(null);
          }}
          itemId={editingId}
          categories={roots}
          outletId={outletId}
          merchantId={merchantId}
        />
      ) : null}
    </div>
  );
}
