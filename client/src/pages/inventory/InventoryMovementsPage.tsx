import { useQuery } from "@tanstack/react-query";
import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Filter, Flame, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DateRangePicker, type DateRangeValue } from "../../components/ui/DateRangePicker";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { inventoryMovementLabel } from "../../lib/inventoryLabels";
import { queryKeys } from "../../lib/queryKeys";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import type { InventoryItemRow, InventoryMovementsListResponse } from "../../types/inventory";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const COLS = "minmax(140px,1fr) minmax(120px,1.1fr) minmax(100px,0.9fr) 88px minmax(100px,1fr) minmax(120px,1.2fr) minmax(100px,1fr)";

const MOVEMENT_TYPE_OPTIONS = [
  { id: "stock_in", label: "Stock in" },
  { id: "adjustment", label: "Adjustment" },
  { id: "wastage", label: "Wastage" },
  { id: "transfer", label: "Transfer" },
  { id: "bom_consumption", label: "Recipe (order)" },
] as const;

function TypeIcon({ type }: { type: string }) {
  if (type === "stock_in") return <ArrowDown className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden />;
  if (type === "wastage") return <Flame className="h-4 w-4 text-warning" strokeWidth={1.75} aria-hidden />;
  if (type === "adjustment" || type === "transfer") {
    return <Wrench className="h-4 w-4 text-muted" strokeWidth={1.75} aria-hidden />;
  }
  return <ArrowUp className="h-4 w-4 text-danger" strokeWidth={1.75} aria-hidden />;
}

function formatReference(refType: string | null, refId: string | null): string {
  if (!refId) return "—";
  const short = refId.length > 10 ? `${refId.slice(0, 8)}…` : refId;
  if (refType === "order") return `Order #${short}`;
  if (refType === "wastage") return `Wastage ${short}`;
  if (refType === "inventory_batch" || refType === "manual_stock_out") return `Ref ${short}`;
  return short;
}

export function InventoryMovementsPage() {
  const outletId = useEffectiveOutletId();
  const [page, setPage] = useState(1);
  const [itemSearch, setItemSearch] = useState("");
  const [itemId, setItemId] = useState<string>("");
  const [itemOpen, setItemOpen] = useState(false);
  const [range, setRange] = useState<DateRangeValue>({ from: null, to: null });
  const [typeOpen, setTypeOpen] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(new Set());
  const typeFilterRef = useRef<HTMLDivElement>(null);
  const itemFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!typeOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!typeFilterRef.current?.contains(e.target as Node)) setTypeOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [typeOpen]);

  useEffect(() => {
    if (!itemOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!itemFilterRef.current?.contains(e.target as Node)) setItemOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [itemOpen]);

  const itemsQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.items(outletId) : ["inventory", "items", "none"],
    queryFn: async () => {
      const res = await api.get<InventoryItemRow[]>("/inventory/items");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const itemOptions = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    let rows = itemsQuery.data ?? [];
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
    return rows.slice(0, 40);
  }, [itemsQuery.data, itemSearch]);

  const selectedItemName = useMemo(() => {
    if (!itemId) return "All items";
    return (itemsQuery.data ?? []).find((r) => r.id === itemId)?.name ?? "Selected item";
  }, [itemsQuery.data, itemId]);

  const filtersKey = useMemo(
    () =>
      JSON.stringify({
        itemId,
        types: [...selectedTypes].sort(),
        from: range.from?.toISOString() ?? null,
        to: range.to?.toISOString() ?? null,
        page,
      }),
    [itemId, selectedTypes, range.from, range.to, page],
  );

  const movementsQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.movements(outletId, filtersKey) : ["inventory", "movements", "none"],
    queryFn: async () => {
      const res = await api.get<InventoryMovementsListResponse>("/inventory/movements", {
        params: {
          page,
          pageSize: 20,
          inventoryItemId: itemId || undefined,
          movementTypes: selectedTypes.size > 0 ? [...selectedTypes].join(",") : undefined,
          dateFrom: range.from ? startOfDay(range.from).toISOString() : undefined,
          dateTo: range.to ? endOfDay(range.to).toISOString() : undefined,
        },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const data = movementsQuery.data;

  const exportCsv = () => {
    const rows = data?.items ?? [];
    const header = ["Date/time", "Item", "Type", "Quantity", "Staff", "Reference", "Notes"];
    const csvRows = rows.map((m) =>
      [
        JSON.stringify(format(parseISO(m.recordedAt), "yyyy-MM-dd HH:mm:ss")),
        JSON.stringify(m.itemName),
        JSON.stringify(m.movementLabel ?? inventoryMovementLabel(m.movementType)),
        m.quantity,
        JSON.stringify(m.staffName ?? ""),
        JSON.stringify(formatReference(m.referenceType, m.referenceId)),
        JSON.stringify(m.notes ?? ""),
      ].join(","),
    );
    const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
    downloadFile(blob, `inventory-movements-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-end">
        <div className="relative min-w-0 flex-1 space-y-2" ref={itemFilterRef}>
          <span className="text-label uppercase tracking-wide text-muted">Item</span>
          <button
            type="button"
            className="mt-1 inline-flex h-9 w-full max-w-md items-center justify-between rounded-lg border border-border bg-card px-3 text-body"
            onClick={() => setItemOpen((o) => !o)}
          >
            <span className="truncate text-left">{selectedItemName}</span>
            <ChevronDown className="h-4 w-4 text-muted" strokeWidth={1.75} />
          </button>
          {itemOpen ? (
            <div className="absolute left-0 top-full z-[180] mt-2 w-full max-w-md rounded-xl border border-border bg-card p-3 shadow-lg">
              <Input
                placeholder="Search item…"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
              />
              <div className="mt-2 max-h-60 overflow-y-auto rounded-lg border border-border">
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-body hover:bg-surface"
                  onClick={() => {
                    setItemId("");
                    setPage(1);
                    setItemOpen(false);
                  }}
                >
                  All items
                </button>
                {itemOptions.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    className={cn(
                      "block w-full px-3 py-2 text-left text-body hover:bg-surface",
                      itemId === it.id && "bg-accent/10 font-medium",
                    )}
                    onClick={() => {
                      setItemId(it.id);
                      setPage(1);
                      setItemOpen(false);
                    }}
                  >
                    {it.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className="relative" ref={typeFilterRef}>
          <Button type="button" variant="secondary" size="sm" onClick={() => setTypeOpen((o) => !o)}>
            <Filter className="mr-1 h-4 w-4" strokeWidth={1.75} aria-hidden />
            Movement types
            {selectedTypes.size > 0 ? (
              <Badge variant="neutral" className="ml-2">
                {selectedTypes.size}
              </Badge>
            ) : null}
          </Button>
          {typeOpen ? (
            <div className="absolute left-0 z-[100] mt-2 min-w-[14rem] rounded-xl border border-border bg-card p-3 shadow-lg">
              <p className="mb-2 text-label font-medium text-muted">Types</p>
              <ul className="space-y-2">
                {MOVEMENT_TYPE_OPTIONS.map((opt) => (
                  <li key={opt.id}>
                    <label className="flex cursor-pointer items-center gap-2 text-body">
                      <input
                        type="checkbox"
                        className="rounded border-border"
                        checked={selectedTypes.has(opt.id)}
                        onChange={() => {
                          setSelectedTypes((prev) => {
                            const next = new Set(prev);
                            if (next.has(opt.id)) next.delete(opt.id);
                            else next.add(opt.id);
                            return next;
                          });
                          setPage(1);
                        }}
                      />
                      {opt.label}
                    </label>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-2 w-full"
                onClick={() => {
                  setSelectedTypes(new Set());
                  setPage(1);
                }}
              >
                Clear types
              </Button>
            </div>
          ) : null}
        </div>
        <div className="min-w-0 self-end">
          <DateRangePicker value={range} onChange={(v) => { setRange(v); setPage(1); }} />
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={exportCsv}>
          Export CSV
        </Button>
      </div>

      {movementsQuery.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : movementsQuery.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(movementsQuery.error)}</p>
      ) : (
        <>
          <Table columnTemplate={COLS}>
            <TableRow header>
              <TableCell>Date / time</TableCell>
              <TableCell>Item</TableCell>
              <TableCell>Type</TableCell>
              <TableCell className="text-right">Qty</TableCell>
              <TableCell>Staff</TableCell>
              <TableCell>Reference</TableCell>
              <TableCell>Notes</TableCell>
            </TableRow>
            {(data?.items?.length ?? 0) === 0 ? (
              <TableRow>
                <TableCell className="py-10 text-center text-muted" style={{ gridColumn: "1 / -1" }}>
                  No movements for this filter.
                </TableCell>
              </TableRow>
            ) : (
              data!.items.map((m) => {
                const inflow = m.quantity > 0;
                return (
                  <TableRow key={m.id}>
                    <TableCell className="text-muted">
                      {format(parseISO(m.recordedAt), "dd MMM yyyy HH:mm")}
                    </TableCell>
                    <TableCell className="font-medium">{m.itemName}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-2">
                        <TypeIcon type={m.movementType} />
                        <span>{m.movementLabel ?? inventoryMovementLabel(m.movementType)}</span>
                      </span>
                    </TableCell>
                    <TableCell className={cn("text-right tabular-nums font-medium", inflow ? "text-success" : "text-danger")}>
                      {inflow ? "+" : ""}
                      {m.quantity}
                    </TableCell>
                    <TableCell className="text-muted">{m.staffName ?? "—"}</TableCell>
                    <TableCell className="text-muted">{formatReference(m.referenceType, m.referenceId)}</TableCell>
                    <TableCell className="max-w-[12rem] truncate text-muted" title={m.notes ?? ""}>
                      {m.notes ?? "—"}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </Table>
          {data && data.total > data.pageSize ? (
            <div className="flex items-center justify-between gap-2">
              <p className="text-body text-muted">
                Page {data.page} · {data.total} rows
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page * data.pageSize >= data.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
