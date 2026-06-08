import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Flame, MoreHorizontal, PackagePlus, Pencil, Plus, SlidersHorizontal, Wrench } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { z } from "zod";
import { DropdownMenu } from "../../components/ui/DropdownMenu";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Toggle } from "../../components/ui/Toggle";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { inventoryMovementLabel } from "../../lib/inventoryLabels";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import type { InventoryItemDetail, InventoryItemRow } from "../../types/inventory";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const COLS =
  "minmax(140px,1.4fr) minmax(100px,1fr) 72px minmax(100px,0.9fr) 88px 88px minmax(100px,1fr) minmax(120px,1fr) 72px";

const UNIT_OPTIONS = ["kg", "g", "L", "ml", "pcs", "box"] as const;

const itemFormSchema = z.object({
  name: z.string().min(1, "Name is required"),
  sku: z.string().optional(),
  unit: z.string().min(1, "Unit is required"),
  category: z.string().optional(),
  reorderThreshold: z.coerce.number().nonnegative(),
  trackExpiry: z.boolean(),
  expiryAlertDays: z.coerce.number().int().min(0).max(3650),
  valuationMethod: z.enum(["fifo", "wac"]),
});

type ItemFormValues = z.infer<typeof itemFormSchema>;

const stockInSchema = z.object({
  inventoryItemId: z.string().uuid("Select an item"),
  quantityReceived: z.coerce.number().positive(),
  unitCost: z.coerce.number().nonnegative(),
  expiryDate: z.string().optional(),
  supplierId: z.string().optional(),
});

type StockInValues = z.infer<typeof stockInSchema>;

const adjustSchema = z.object({
  quantity: z.coerce.number().positive(),
  movementType: z.enum(["adjustment", "transfer"]),
  notes: z.string().min(1, "Notes are required"),
});

type AdjustValues = z.infer<typeof adjustSchema>;

function valuationLabel(v: string) {
  const u = v.toLowerCase();
  if (u === "fifo") return "FIFO";
  if (u === "wac" || u.includes("weight")) return "WAC";
  return v.toUpperCase();
}

function MovementRowIcon({ type }: { type: string }) {
  if (type === "stock_in") return <ArrowDown className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden />;
  if (type === "wastage") return <Flame className="h-4 w-4 text-warning" strokeWidth={1.75} aria-hidden />;
  if (type === "adjustment" || type === "transfer") {
    return <Wrench className="h-4 w-4 text-muted" strokeWidth={1.75} aria-hidden />;
  }
  return <ArrowUp className="h-4 w-4 text-danger" strokeWidth={1.75} aria-hidden />;
}

function expiryCellClass(isSoon: boolean, hasDate: boolean) {
  if (!hasDate) return "text-muted";
  return isSoon ? "font-medium text-warning" : "text-primary";
}

export function InventoryItemsPage() {
  const merchantId = useAuthStore((s) => s.user?.merchant_id);
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get("lowStock") === "1");
  const [expiringOnly, setExpiringOnly] = useState(searchParams.get("expiring") === "1");

  const [detailId, setDetailId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [stockInOpen, setStockInOpen] = useState(false);
  const [stockInPrefillItemId, setStockInPrefillItemId] = useState<string | null>(null);
  const [adjustItem, setAdjustItem] = useState<InventoryItemRow | null>(null);

  useEffect(() => {
    setLowStockOnly(searchParams.get("lowStock") === "1");
    setExpiringOnly(searchParams.get("expiring") === "1");
  }, [searchParams]);

  const syncLowStockUrl = useCallback(
    (on: boolean) => {
      setLowStockOnly(on);
      const next = new URLSearchParams(searchParams);
      if (on) next.set("lowStock", "1");
      else next.delete("lowStock");
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const syncExpiringUrl = useCallback(
    (on: boolean) => {
      setExpiringOnly(on);
      const next = new URLSearchParams(searchParams);
      if (on) next.set("expiring", "1");
      else next.delete("expiring");
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const listQuery = useQuery({
    queryKey: outletId
      ? [...queryKeys.inventory.items(outletId), search.trim(), category, lowStockOnly]
      : ["inventory", "items", "none"],
    queryFn: async () => {
      const res = await api.get<InventoryItemRow[]>("/inventory/items", {
        params: {
          search: search.trim() || undefined,
          category: category || undefined,
          isLowStock: lowStockOnly ? "true" : undefined,
        },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const rows = useMemo(() => {
    let r = listQuery.data ?? [];
    if (expiringOnly) r = r.filter((x) => x.isExpiringSoon);
    return r;
  }, [listQuery.data, expiringOnly]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of listQuery.data ?? []) {
      if (it.category?.trim()) set.add(it.category.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [listQuery.data]);

  const detailQuery = useQuery({
    queryKey: detailId ? queryKeys.inventory.itemDetail(detailId) : ["inventory", "item", "none"],
    queryFn: async () => {
      const res = await api.get<InventoryItemDetail>(`/inventory/items/${detailId}`);
      return res.data;
    },
    enabled: Boolean(detailId && outletId),
  });

  const suppliersQuery = useQuery({
    queryKey: merchantId ? queryKeys.inventory.suppliers(merchantId, "") : ["inventory", "suppliers", "none"],
    queryFn: async () => {
      const res = await api.get<Array<{ id: string; name: string }>>("/inventory/suppliers");
      return res.data;
    },
    enabled: Boolean(merchantId),
  });

  const editQuery = useQuery({
    queryKey: editId ? queryKeys.inventory.itemDetail(editId) : ["inventory", "itemEdit", "none"],
    queryFn: async () => {
      const res = await api.get<InventoryItemDetail>(`/inventory/items/${editId}`);
      return res.data;
    },
    enabled: Boolean(editId),
  });

  const itemForm = useForm<ItemFormValues>({
    resolver: zodResolver(itemFormSchema),
    defaultValues: {
      name: "",
      sku: "",
      unit: "pcs",
      category: "",
      reorderThreshold: 0,
      trackExpiry: false,
      expiryAlertDays: 7,
      valuationMethod: "fifo",
    },
  });

  const editForm = useForm<ItemFormValues>({
    resolver: zodResolver(itemFormSchema),
  });

  useEffect(() => {
    if (!editId || !editQuery.data) return;
    const d = editQuery.data;
    const vm = d.valuationMethod.toLowerCase() === "wac" ? "wac" : "fifo";
    editForm.reset({
      name: d.name,
      sku: d.sku ?? "",
      unit: d.unit,
      category: d.category ?? "",
      reorderThreshold: d.reorderThreshold,
      trackExpiry: d.trackExpiry,
      expiryAlertDays: d.expiryAlertDays,
      valuationMethod: vm,
    });
  }, [editId, editQuery.data, editForm]);

  const createMutation = useMutation({
    mutationFn: async (body: ItemFormValues) => {
      await api.post("/inventory/items", {
        name: body.name.trim(),
        sku: body.sku?.trim() || null,
        unit: body.unit.trim(),
        category: body.category?.trim() || null,
        reorderThreshold: body.reorderThreshold,
        trackExpiry: body.trackExpiry,
        expiryAlertDays: body.expiryAlertDays,
        valuationMethod: body.valuationMethod,
      });
    },
    onSuccess: () => {
      if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
      emitToast("Item created", "info");
      setAddOpen(false);
      itemForm.reset();
    },
  });

  const patchMutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: ItemFormValues }) => {
      await api.patch(`/inventory/items/${id}`, {
        name: body.name.trim(),
        sku: body.sku?.trim() || null,
        unit: body.unit.trim(),
        category: body.category?.trim() || null,
        reorderThreshold: body.reorderThreshold,
        trackExpiry: body.trackExpiry,
        expiryAlertDays: body.expiryAlertDays,
        valuationMethod: body.valuationMethod,
      });
    },
    onSuccess: (_, v) => {
      if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.itemDetail(v.id) });
      emitToast("Item updated", "info");
      setEditId(null);
    },
  });

  const stockInForm = useForm<StockInValues>({
    resolver: zodResolver(stockInSchema),
    defaultValues: {
      inventoryItemId: "",
      quantityReceived: 1,
      unitCost: 0,
      expiryDate: "",
      supplierId: "",
    },
  });

  useEffect(() => {
    if (!stockInOpen) return;
    const id = stockInPrefillItemId ?? detailId ?? "";
    stockInForm.reset({
      inventoryItemId: id,
      quantityReceived: 1,
      unitCost: 0,
      expiryDate: "",
      supplierId: "",
    });
  }, [stockInOpen, stockInPrefillItemId, detailId, stockInForm]);

  const stockInMutation = useMutation({
    mutationFn: async (body: StockInValues) => {
      await api.post("/inventory/stock-in", {
        inventoryItemId: body.inventoryItemId,
        quantityReceived: body.quantityReceived,
        unitCost: body.unitCost,
        expiryDate: body.expiryDate ? new Date(body.expiryDate).toISOString() : null,
        supplierId: body.supplierId?.trim() ? body.supplierId : null,
        purchaseOrderId: null,
      });
    },
    onSuccess: (_, v) => {
      if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.itemDetail(v.inventoryItemId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.batches(v.inventoryItemId) });
      const item = (listQuery.data ?? []).find((x) => x.id === v.inventoryItemId);
      emitToast(`Stock received — ${item?.name ?? "Item"} +${v.quantityReceived} ${item?.unit ?? ""}`.trim(), "info");
      setStockInOpen(false);
      setStockInPrefillItemId(null);
    },
  });

  const adjustForm = useForm<AdjustValues>({
    resolver: zodResolver(adjustSchema),
    defaultValues: { quantity: 1, movementType: "adjustment", notes: "" },
  });

  useEffect(() => {
    if (adjustItem) adjustForm.reset({ quantity: 1, movementType: "adjustment", notes: "" });
  }, [adjustItem, adjustForm]);

  const adjustMutation = useMutation({
    mutationFn: async (body: AdjustValues & { inventoryItemId: string }) => {
      await api.post("/inventory/stock-out", {
        inventoryItemId: body.inventoryItemId,
        quantity: body.quantity,
        movementType: body.movementType,
        notes: body.notes,
      });
    },
    onSuccess: (_, v) => {
      if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.itemDetail(v.inventoryItemId) });
      emitToast("Stock adjusted", "info");
      setAdjustItem(null);
    },
  });

  const detail = detailQuery.data;
  const trackExpiryForStockIn =
    detail?.trackExpiry ?? (listQuery.data ?? []).find((x) => x.id === stockInForm.watch("inventoryItemId"))?.trackExpiry;

  const exportCsv = () => {
    const header = ["Name", "SKU", "Unit", "Category", "Current stock", "Reorder threshold", "Valuation", "Status"];
    const csvRows = rows.map((r) => {
      const statuses = [r.isLowStock ? "Low stock" : "", r.isExpiringSoon ? "Expiring soon" : ""]
        .filter(Boolean)
        .join("; ");
      return [
        JSON.stringify(r.name),
        JSON.stringify(r.sku ?? ""),
        JSON.stringify(r.unit),
        JSON.stringify(r.category ?? ""),
        r.currentStock,
        r.reorderThreshold,
        JSON.stringify(valuationLabel(r.valuationMethod)),
        JSON.stringify(statuses),
      ].join(",");
    });
    const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
    downloadFile(blob, `inventory-items-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            className="sm:max-w-xs"
            placeholder="Search items…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search inventory items"
          />
          <select
            className="h-9 rounded-lg border border-border bg-card px-3 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent sm:max-w-[11rem]"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-body text-muted">
            <Toggle checked={lowStockOnly} onChange={syncLowStockUrl} aria-label="Low stock only" />
            Low stock only
          </label>
          <label className="flex items-center gap-2 text-body text-muted">
            <Toggle checked={expiringOnly} onChange={syncExpiringUrl} aria-label="Expiring soon only" />
            Expiring soon
          </label>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setStockInPrefillItemId(null);
              setStockInOpen(true);
            }}
          >
            Record stock receipt
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={exportCsv}>
            Export CSV
          </Button>
          <Button type="button" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1 h-4 w-4" strokeWidth={1.75} aria-hidden />
            Add item
          </Button>
        </div>
      </div>

      {listQuery.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : listQuery.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(listQuery.error)}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table columnTemplate={COLS} className="min-w-[1020px] overflow-x-hidden overflow-y-visible">
          <TableRow header>
            <TableCell>Name</TableCell>
            <TableCell>SKU</TableCell>
            <TableCell>Unit</TableCell>
            <TableCell>Category</TableCell>
            <TableCell className="text-right">Stock</TableCell>
            <TableCell className="text-right">Reorder</TableCell>
            <TableCell>Valuation</TableCell>
            <TableCell>Status</TableCell>
            <TableCell className="px-1">&nbsp;</TableCell>
          </TableRow>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell className="py-10 text-center text-muted" style={{ gridColumn: "1 / -1" }}>
                No items match your filters.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow key={row.id} onClick={() => setDetailId(row.id)}>
                <TableCell className="font-medium text-primary">{row.name}</TableCell>
                <TableCell className={row.sku ? "text-primary" : "text-muted"}>{row.sku || "—"}</TableCell>
                <TableCell>{row.unit}</TableCell>
                <TableCell className="text-muted">{row.category || "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{row.currentStock}</TableCell>
                <TableCell className="text-right tabular-nums text-muted">{row.reorderThreshold}</TableCell>
                <TableCell>
                  <Badge variant="neutral">{valuationLabel(row.valuationMethod)}</Badge>
                </TableCell>
                <TableCell>
                  <span className="flex flex-wrap gap-1">
                    {row.isLowStock ? (
                      <Badge variant="danger" className="text-label">
                        Low stock
                      </Badge>
                    ) : null}
                    {row.isExpiringSoon ? (
                      <Badge variant="warning" className="text-label">
                        Expiring soon
                      </Badge>
                    ) : null}
                    {!row.isLowStock && !row.isExpiringSoon ? <Badge variant="neutral">Normal</Badge> : null}
                  </span>
                </TableCell>
                <TableCell
                  className="px-2"
                  onClick={(e) => {
                    e.stopPropagation();
                  }}
                >
                  <DropdownMenu
                    align="right"
                    trigger={<MoreHorizontal className="h-4 w-4" strokeWidth={1.75} />}
                    items={[
                      {
                        label: "Adjust stock",
                        icon: <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden />,
                        onClick: () => setAdjustItem(row),
                      },
                      {
                        label: "Add stock",
                        icon: <PackagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden />,
                        onClick: () => {
                          setStockInPrefillItemId(row.id);
                          setStockInOpen(true);
                        },
                      },
                      {
                        label: "Edit",
                        icon: <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden />,
                        onClick: () => setEditId(row.id),
                      },
                    ]}
                  />
                </TableCell>
              </TableRow>
            ))
          )}
          </Table>
        </div>
      )}

      <SlideOver isOpen={addOpen} onClose={() => setAddOpen(false)} title="Add inventory item" zIndex={320}>
        <form
          className="flex flex-col gap-4"
          onSubmit={itemForm.handleSubmit((v) => createMutation.mutate(v))}
        >
          <Input label="Item name" {...itemForm.register("name")} error={itemForm.formState.errors.name?.message} />
          <Input label="SKU (optional)" {...itemForm.register("sku")} />
          <div>
            <span className="text-label uppercase tracking-wide text-muted">Unit</span>
            <Input list="inv-unit-preset" {...itemForm.register("unit")} className="mt-1" placeholder="e.g. kg, pcs" />
            <datalist id="inv-unit-preset">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
            {itemForm.formState.errors.unit ? (
              <p className="mt-1 text-body text-danger">{itemForm.formState.errors.unit.message}</p>
            ) : null}
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-muted">Category (optional)</span>
            <select
              className="h-9 rounded-lg border border-border bg-card px-3 text-body"
              value={itemForm.watch("category") ?? ""}
              onChange={(e) => itemForm.setValue("category", e.target.value)}
            >
              <option value="">Select…</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <Input
            label="Reorder threshold"
            type="number"
            min={0}
            step="0.001"
            {...itemForm.register("reorderThreshold")}
            error={itemForm.formState.errors.reorderThreshold?.message}
          />
          <label className="flex items-center gap-2 text-body">
            <input
              type="checkbox"
              className="rounded border-border"
              checked={itemForm.watch("trackExpiry")}
              onChange={(e) => itemForm.setValue("trackExpiry", e.target.checked)}
            />
            Track expiry
          </label>
          {itemForm.watch("trackExpiry") ? (
            <Input
              label="Expiry alert (days before)"
              type="number"
              min={0}
              {...itemForm.register("expiryAlertDays")}
            />
          ) : null}
          <div>
            <span className="text-label uppercase tracking-wide text-muted">Valuation</span>
            <div className="mt-2 inline-flex rounded-lg border border-border p-0.5">
              {(["fifo", "wac"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={cn(
                    "rounded-md px-3 py-1.5 text-body font-medium transition-colors",
                    itemForm.watch("valuationMethod") === m ? "bg-accent text-white" : "text-muted hover:text-primary",
                  )}
                  onClick={() => itemForm.setValue("valuationMethod", m)}
                >
                  {m === "fifo" ? "FIFO" : "Weighted avg."}
                </button>
              ))}
            </div>
          </div>
          {createMutation.isError ? (
            <p className="text-body text-danger">{getApiErrorMessage(createMutation.error)}</p>
          ) : null}
          <Button type="submit" loading={createMutation.isPending}>
            Save
          </Button>
        </form>
      </SlideOver>

      <SlideOver isOpen={Boolean(editId)} onClose={() => setEditId(null)} title="Edit inventory item" zIndex={320}>
        {editQuery.isLoading ? (
          <Spinner />
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={editForm.handleSubmit((v) => {
              if (!editId) return;
              patchMutation.mutate({ id: editId, body: v });
            })}
          >
            <Input label="Item name" {...editForm.register("name")} error={editForm.formState.errors.name?.message} />
            <Input label="SKU (optional)" {...editForm.register("sku")} />
            <div>
              <span className="text-label uppercase tracking-wide text-muted">Unit</span>
              <Input list="inv-unit-preset-edit" {...editForm.register("unit")} className="mt-1" />
              <datalist id="inv-unit-preset-edit">
                {UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase tracking-wide text-muted">Category (optional)</span>
              <select
                className="h-9 rounded-lg border border-border bg-card px-3 text-body"
                value={editForm.watch("category") ?? ""}
                onChange={(e) => editForm.setValue("category", e.target.value)}
              >
                <option value="">Select…</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Reorder threshold"
              type="number"
              min={0}
              step="0.001"
              {...editForm.register("reorderThreshold")}
            />
            <label className="flex items-center gap-2 text-body">
              <input
                type="checkbox"
                className="rounded border-border"
                checked={editForm.watch("trackExpiry")}
                onChange={(e) => editForm.setValue("trackExpiry", e.target.checked)}
              />
              Track expiry
            </label>
            {editForm.watch("trackExpiry") ? (
              <Input label="Expiry alert (days)" type="number" min={0} {...editForm.register("expiryAlertDays")} />
            ) : null}
            <div>
              <span className="text-label uppercase tracking-wide text-muted">Valuation</span>
              <div className="mt-2 inline-flex rounded-lg border border-border p-0.5">
                {(["fifo", "wac"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={cn(
                      "rounded-md px-3 py-1.5 text-body font-medium transition-colors",
                      editForm.watch("valuationMethod") === m ? "bg-accent text-white" : "text-muted hover:text-primary",
                    )}
                    onClick={() => editForm.setValue("valuationMethod", m)}
                  >
                    {m === "fifo" ? "FIFO" : "Weighted avg."}
                  </button>
                ))}
              </div>
            </div>
            {patchMutation.isError ? (
              <p className="text-body text-danger">{getApiErrorMessage(patchMutation.error)}</p>
            ) : null}
            <Button type="submit" loading={patchMutation.isPending}>
              Save changes
            </Button>
          </form>
        )}
      </SlideOver>

      <SlideOver
        isOpen={stockInOpen}
        onClose={() => {
          setStockInOpen(false);
          setStockInPrefillItemId(null);
        }}
        title="Record stock receipt"
        zIndex={320}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={stockInForm.handleSubmit((v) => stockInMutation.mutate(v))}
        >
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-muted">Item</span>
            <select
              className="h-9 rounded-lg border border-border bg-card px-3 text-body"
              {...stockInForm.register("inventoryItemId")}
            >
              <option value="">Select…</option>
              {(listQuery.data ?? []).map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name}
                </option>
              ))}
            </select>
            {stockInForm.formState.errors.inventoryItemId ? (
              <p className="text-body text-danger">{stockInForm.formState.errors.inventoryItemId.message}</p>
            ) : null}
          </label>
          <Input
            label="Quantity received"
            type="number"
            min={0}
            step="0.001"
            {...stockInForm.register("quantityReceived")}
          />
          <Input label="Unit cost" type="number" min={0} step="0.0001" {...stockInForm.register("unitCost")} />
          {trackExpiryForStockIn ? (
            <Input label="Expiry date (optional)" type="date" {...stockInForm.register("expiryDate")} />
          ) : null}
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-muted">Supplier</span>
            <select
              className="h-9 rounded-lg border border-border bg-card px-3 text-body"
              {...stockInForm.register("supplierId")}
            >
              <option value="">No supplier</option>
              {(suppliersQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {stockInMutation.isError ? (
            <p className="text-body text-danger">{getApiErrorMessage(stockInMutation.error)}</p>
          ) : null}
          <Button type="submit" loading={stockInMutation.isPending}>
            Receive stock
          </Button>
        </form>
      </SlideOver>

      <SlideOver
        isOpen={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title="Item detail"
        className="max-w-4xl"
        zIndex={300}
      >
        {detailQuery.isLoading ? (
          <Spinner />
        ) : detail ? (
          <div className="space-y-8">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-heading font-semibold text-primary">{detail.name}</h3>
                  <p className="mt-1 text-body text-muted">SKU: {detail.sku || "—"}</p>
                </div>
                <div className="text-right">
                  <p className="text-title font-semibold tabular-nums text-primary">{detail.currentStock}</p>
                  <p className="text-label text-muted">{detail.unit} on hand</p>
                </div>
              </div>
              {detail.isLowStock ? (
                <Badge variant="danger" className="mt-2">
                  Low stock
                </Badge>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setStockInPrefillItemId(detail.id);
                    setStockInOpen(true);
                  }}
                >
                  Add stock
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setEditId(detail.id)}>
                  Edit item
                </Button>
              </div>
            </div>

            <section>
              <h4 className="mb-2 text-body font-semibold text-primary">Active batches</h4>
              <Table columnTemplate="minmax(100px,1fr) 88px 88px minmax(100px,1fr) minmax(100px,1fr)">
                <TableRow header>
                  <TableCell>Received</TableCell>
                  <TableCell className="text-right">Remaining</TableCell>
                  <TableCell className="text-right">Unit cost</TableCell>
                  <TableCell>Expiry</TableCell>
                  <TableCell>Supplier</TableCell>
                </TableRow>
                {detail.batches.length === 0 ? (
                  <TableRow>
                    <TableCell className="py-6 text-center text-muted" style={{ gridColumn: "1 / -1" }}>
                      No batches yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  detail.batches.map((b) => {
                    const exp = b.expiryDate ? new Date(b.expiryDate) : null;
                    const soon =
                      exp &&
                      detail.trackExpiry &&
                      exp.getTime() - Date.now() <= detail.expiryAlertDays * 86_400_000;
                    return (
                      <TableRow key={b.id}>
                        <TableCell className="text-muted">
                          {new Date(b.receivedAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{b.quantityRemaining}</TableCell>
                        <TableCell className="text-right tabular-nums">{b.unitCost.toFixed(4)}</TableCell>
                        <TableCell className={expiryCellClass(Boolean(soon), Boolean(exp))}>
                          {!detail.trackExpiry ? "—" : exp ? exp.toLocaleDateString() : "—"}
                        </TableCell>
                        <TableCell className="text-muted">{b.supplierName || "—"}</TableCell>
                      </TableRow>
                    );
                  })
                )}
              </Table>
            </section>

            <section>
              <h4 className="mb-2 text-body font-semibold text-primary">Last 20 movements</h4>
              <ul className="space-y-2">
                {detail.movements.map((m) => {
                  const inflow = m.quantity > 0;
                  const note = m.notes ?? m.reason;
                  return (
                    <li
                      key={m.id}
                      className="flex items-start gap-3 rounded-lg border border-border bg-surface/40 px-3 py-2"
                    >
                      <MovementRowIcon type={m.movementType} />
                      <div className="min-w-0 flex-1">
                        <p className="text-body text-primary">
                          <span className={inflow ? "font-medium text-success" : "font-medium text-danger"}>
                            {inflow ? "+" : "−"}
                            {Math.abs(m.quantity)}
                          </span>
                          <span className="ml-2 text-muted">{m.movementLabel ?? inventoryMovementLabel(m.movementType)}</span>
                        </p>
                        <p className="text-label text-muted">
                          {new Date(m.recordedAt).toLocaleString()}
                          {m.staffName ? ` · ${m.staffName}` : ""}
                        </p>
                        {note ? <p className="mt-0.5 text-body text-muted">{note}</p> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        ) : null}
      </SlideOver>

      {adjustItem ? (
        <Modal
          open
          dismissible
          title="Adjust stock"
          onClose={() => setAdjustItem(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setAdjustItem(null)}>
                Cancel
              </Button>
              <Button type="submit" form="adjust-stock-form" loading={adjustMutation.isPending}>
                Deduct
              </Button>
            </>
          }
        >
          <p className="mb-3 text-body text-muted">{adjustItem.name}</p>
          <form
            id="adjust-stock-form"
            className="flex flex-col gap-3"
            onSubmit={adjustForm.handleSubmit((v) => adjustMutation.mutate({ ...v, inventoryItemId: adjustItem.id }))}
          >
            <Input
              label="Quantity to deduct"
              type="number"
              min={0}
              step="0.001"
              {...adjustForm.register("quantity")}
            />
            <div>
              <span className="text-label uppercase tracking-wide text-muted">Reason type</span>
              <div className="mt-2 inline-flex rounded-lg border border-border p-0.5">
                {(["adjustment", "transfer"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={cn(
                      "rounded-md px-3 py-1.5 text-body font-medium capitalize transition-colors",
                      adjustForm.watch("movementType") === m ? "bg-accent text-white" : "text-muted hover:text-primary",
                    )}
                    onClick={() => adjustForm.setValue("movementType", m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase tracking-wide text-muted">Notes</span>
              <textarea
                className="min-h-[5rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-accent"
                {...adjustForm.register("notes")}
              />
            </label>
            {adjustMutation.isError ? (
              <p className="text-body text-danger">{getApiErrorMessage(adjustMutation.error)}</p>
            ) : null}
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
