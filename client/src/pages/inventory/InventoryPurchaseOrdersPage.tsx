import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import { Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm, useWatch, type UseFormRegister, type UseFormSetValue, type UseFormWatch } from "react-hook-form";
import { useLocation } from "react-router-dom";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DatePicker } from "../../components/ui/DatePicker";
import { DateRangePicker, type DateRangeValue } from "../../components/ui/DateRangePicker";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import type {
  InventoryItemRow,
  PurchaseOrderDetailResponse,
  PurchaseOrderListRow,
  PurchaseOrdersListResponse,
  SupplierRow,
} from "../../types/inventory";

const COLS =
  "minmax(100px,1fr) minmax(120px,1.2fr) minmax(100px,1fr) minmax(110px,1fr) minmax(88px,0.9fr) 72px minmax(100px,1fr)";

const STATUS_PILLS: Array<{ value: string; label: string }> = [
  { value: "", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "partially_received", label: "Partially received" },
  { value: "received", label: "Received" },
  { value: "cancelled", label: "Cancelled" },
  { value: "closed_with_variance", label: "Closed w/ variance" },
];

function poBadgeVariant(status: string): ComponentProps<typeof Badge>["variant"] {
  if (status === "draft") return "neutral";
  if (status === "sent") return "neutral";
  if (status === "partially_received") return "warning";
  if (status === "received") return "success";
  if (status === "cancelled") return "neutral";
  if (status === "closed_with_variance") return "warning";
  return "neutral";
}

function poBadgeClass(status: string): string {
  if (status === "sent") return "!bg-sky-500/15 !text-sky-800 dark:!text-sky-200 border border-sky-500/30";
  return "";
}

const lineSchema = z.object({
  inventoryItemId: z.string().uuid("Select an item"),
  quantityOrdered: z.coerce.number().positive(),
  unitCost: z.coerce.number().positive(),
});

const createPoSchema = z.object({
  supplierId: z.string().uuid("Select a supplier"),
  expectedDeliveryDate: z.date().nullable().optional(),
  notes: z.string().optional(),
  lineItems: z.array(lineSchema).min(1, "Add at least one line"),
});

type CreatePoValues = z.infer<typeof createPoSchema>;

const patchDraftSchema = createPoSchema.omit({ supplierId: true });
type PatchDraftValues = z.infer<typeof patchDraftSchema>;

type PoLineFormValues = {
  lineItems: Array<{ inventoryItemId: string; quantityOrdered: number; unitCost: number }>;
};

function filtersKey(parts: Record<string, string | number | undefined | null>) {
  return JSON.stringify(parts);
}

export function InventoryPurchaseOrdersPage() {
  const merchantId = useAuthStore((s) => s.user?.merchant_id);
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const location = useLocation() as { state?: { openPoId?: string } };

  const [statusFilter, setStatusFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [createdRange, setCreatedRange] = useState<DateRangeValue>({ from: null, to: null });
  const [expectedRange, setExpectedRange] = useState<DateRangeValue>({ from: null, to: null });
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editDraftOpen, setEditDraftOpen] = useState(false);
  const [cancelPo, setCancelPo] = useState<PurchaseOrderDetailResponse | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [receiptPo, setReceiptPo] = useState<PurchaseOrderDetailResponse | null>(null);

  useEffect(() => {
    const id = location.state?.openPoId;
    if (id) {
      setDetailId(id);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const fk = useMemo(
    () =>
      filtersKey({
        status: statusFilter || undefined,
        supplierId: supplierFilter || undefined,
        dateFrom: createdRange.from ? startOfDay(createdRange.from).toISOString() : undefined,
        dateTo: createdRange.to ? endOfDay(createdRange.to).toISOString() : undefined,
        expectedDateFrom: expectedRange.from ? startOfDay(expectedRange.from).toISOString() : undefined,
        expectedDateTo: expectedRange.to ? endOfDay(expectedRange.to).toISOString() : undefined,
        page,
      }),
    [statusFilter, supplierFilter, createdRange.from, createdRange.to, expectedRange.from, expectedRange.to, page],
  );

  const listQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.purchaseOrders(outletId, fk) : ["inventory", "po", "none"],
    queryFn: async () => {
      const res = await api.get<PurchaseOrdersListResponse>("/inventory/purchase-orders", {
        params: {
          page,
          pageSize: 20,
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(supplierFilter ? { supplierId: supplierFilter } : {}),
          ...(createdRange.from ? { dateFrom: startOfDay(createdRange.from).toISOString() } : {}),
          ...(createdRange.to ? { dateTo: endOfDay(createdRange.to).toISOString() } : {}),
          ...(expectedRange.from ? { expectedDateFrom: startOfDay(expectedRange.from).toISOString() } : {}),
          ...(expectedRange.to ? { expectedDateTo: endOfDay(expectedRange.to).toISOString() } : {}),
        },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const suppliersQuery = useQuery({
    queryKey: merchantId ? queryKeys.inventory.suppliers(merchantId, "") : ["inventory", "suppliers", "none"],
    queryFn: async () => {
      const res = await api.get<SupplierRow[]>("/inventory/suppliers");
      return res.data;
    },
    enabled: Boolean(merchantId),
  });

  const itemsQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.items(outletId) : ["inventory", "items", "none"],
    queryFn: async () => {
      const res = await api.get<InventoryItemRow[]>("/inventory/items");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const detailQuery = useQuery({
    queryKey: detailId ? queryKeys.inventory.purchaseOrderDetail(detailId) : ["inventory", "poDetail", "none"],
    queryFn: async () => {
      const res = await api.get<PurchaseOrderDetailResponse>(`/inventory/purchase-orders/${detailId}`);
      return res.data;
    },
    enabled: Boolean(detailId),
  });

  const createForm = useForm<CreatePoValues>({
    resolver: zodResolver(createPoSchema),
    defaultValues: {
      supplierId: "",
      expectedDeliveryDate: null,
      notes: "",
      lineItems: [{ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: createForm.control, name: "lineItems" });

  const createMutation = useMutation({
    mutationFn: async (v: CreatePoValues) => {
      const res = await api.post<{ id: string; poNumber: string }>("/inventory/purchase-orders", {
        supplierId: v.supplierId,
        expectedDeliveryDate: v.expectedDeliveryDate ? v.expectedDeliveryDate.toISOString() : null,
        notes: v.notes?.trim() || null,
        lineItems: v.lineItems.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantityOrdered: l.quantityOrdered,
          unitCost: l.unitCost,
        })),
      });
      return res.data;
    },
    onSuccess: (data) => {
      if (outletId) {
        void queryClient.invalidateQueries({
          predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
        });
      }
      emitToast(`Created ${data.poNumber}`, "info");
      setCreateOpen(false);
      createForm.reset({
        supplierId: "",
        expectedDeliveryDate: null,
        notes: "",
        lineItems: [{ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 }],
      });
      setDetailId(data.id);
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/inventory/purchase-orders/${id}/send`);
    },
    onSuccess: (_, id) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(id) });
      if (outletId) {
        void queryClient.invalidateQueries({
          predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
        });
      }
      emitToast("PO sent to supplier", "info");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      await api.patch(`/inventory/purchase-orders/${id}/cancel`, { reason });
    },
    onSuccess: (_, { id }) => {
      if (outletId) {
        void queryClient.invalidateQueries({
          predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
        });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(id) });
      emitToast("Purchase order cancelled", "info");
      setCancelPo(null);
      setCancelReason("");
      setDetailId(null);
    },
  });

  const lineTotals = useWatch({ control: createForm.control, name: "lineItems" });
  const liveTotal = useMemo(() => {
    return (lineTotals ?? []).reduce((s, l) => s + (l.quantityOrdered || 0) * (l.unitCost || 0), 0);
  }, [lineTotals]);

  const po = detailQuery.data;

  const exportCsv = () => {
    const rows = listQuery.data?.items ?? [];
    const header = ["PO number", "Supplier", "Status", "Expected delivery", "Total", "Items", "Created"];
    const csvRows = rows.map((r) =>
      [
        JSON.stringify(r.poNumber),
        JSON.stringify(r.supplierName),
        JSON.stringify(r.statusBadge.label),
        JSON.stringify(r.expectedDeliveryDate ? format(parseISO(r.expectedDeliveryDate), "yyyy-MM-dd") : ""),
        r.totalAmount,
        r.itemCount,
        JSON.stringify(format(parseISO(r.createdAt), "yyyy-MM-dd")),
      ].join(","),
    );
    const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
    downloadFile(blob, `inventory-purchase-orders-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="flex max-w-full gap-1 overflow-x-auto pb-1">
            {STATUS_PILLS.map((p) => (
              <button
                key={p.value || "all"}
                type="button"
                onClick={() => {
                  setStatusFilter(p.value);
                  setPage(1);
                }}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-body transition-colors",
                  statusFilter === p.value ? "bg-accent/15 font-medium text-accent" : "bg-surface text-muted",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <select
            className="h-9 max-w-[12rem] shrink-0 rounded-lg border border-border bg-surface px-2 text-body"
            value={supplierFilter}
            onChange={(e) => {
              setSupplierFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All suppliers</option>
            {(suppliersQuery.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1">
            <span className="text-label text-muted">Created date</span>
            <DateRangePicker value={createdRange} onChange={(v) => { setCreatedRange(v); setPage(1); }} />
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1">
            <span className="text-label text-muted">Expected delivery date</span>
            <DateRangePicker value={expectedRange} onChange={(v) => { setExpectedRange(v); setPage(1); }} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={exportCsv}>
            Export CSV
          </Button>
          <Button type="button" className="gap-2 shrink-0" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            Create PO
          </Button>
        </div>
      </div>

      {listQuery.isLoading ? (
        <Spinner />
      ) : listQuery.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(listQuery.error)}</p>
      ) : (
        <Table columnTemplate={COLS}>
          <TableRow header>
            <TableCell>PO number</TableCell>
            <TableCell>Supplier</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Expected delivery</TableCell>
            <TableCell className="text-right">Total</TableCell>
            <TableCell className="text-right">Items</TableCell>
            <TableCell>Created</TableCell>
          </TableRow>
          {(listQuery.data?.items?.length ?? 0) === 0 ? (
            <TableRow>
              <TableCell className="py-8 text-center text-muted" style={{ gridColumn: "1 / -1" }}>
                No purchase orders.
              </TableCell>
            </TableRow>
          ) : (
            listQuery.data!.items.map((row: PurchaseOrderListRow) => (
              <TableRow
                key={row.id}
                className="cursor-pointer hover:bg-surface/50"
                onClick={() => setDetailId(row.id)}
              >
                <TableCell className="font-medium text-primary">{row.poNumber}</TableCell>
                <TableCell>{row.supplierName}</TableCell>
                <TableCell>
                  <Badge
                    variant={poBadgeVariant(row.statusBadge.status)}
                    className={poBadgeClass(row.statusBadge.status)}
                  >
                    {row.statusBadge.label}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted">
                  {row.expectedDeliveryDate ? format(parseISO(row.expectedDeliveryDate), "dd MMM yyyy") : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(row.totalAmount)}</TableCell>
                <TableCell className="text-right">{row.itemCount}</TableCell>
                <TableCell className="text-muted">{format(parseISO(row.createdAt), "dd MMM yyyy")}</TableCell>
              </TableRow>
            ))
          )}
        </Table>
      )}

      {listQuery.data && listQuery.data.total > listQuery.data.pageSize ? (
        <div className="flex justify-center gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="self-center text-body text-muted">
            Page {page} of {Math.ceil(listQuery.data.total / listQuery.data.pageSize)}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={page * listQuery.data.pageSize >= listQuery.data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}

      {/* Create PO */}
      <SlideOver isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create purchase order" className="max-w-[48rem]">
        <form className="space-y-4" onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v))}>
          <div>
            <span className="text-label uppercase tracking-wide text-muted">Supplier</span>
            <select
              className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-body"
              value={createForm.watch("supplierId") ?? ""}
              onChange={(e) => createForm.setValue("supplierId", e.target.value, { shouldValidate: true })}
            >
              <option value="">Select supplier…</option>
              {(suppliersQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {createForm.formState.errors.supplierId ? (
              <p className="mt-1 text-body text-danger">{createForm.formState.errors.supplierId.message}</p>
            ) : null}
          </div>
          <div>
            <span className="text-label uppercase tracking-wide text-muted">Expected delivery</span>
            <div className="mt-1">
              <DatePicker
                value={createForm.watch("expectedDeliveryDate") ?? null}
                onChange={(d) => createForm.setValue("expectedDeliveryDate", d, { shouldValidate: true })}
                placeholder="Select date"
              />
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-muted">Notes</span>
            <textarea
              className="min-h-[4rem] rounded-lg border border-border bg-surface px-3 py-2 text-body"
              {...createForm.register("notes")}
            />
          </label>

          <div>
            <h3 className="mb-2 text-body font-semibold text-primary">Line items</h3>
            <div className="space-y-3">
              {fields.map((field, idx) => (
                <PoLineRow
                  key={field.id}
                  index={idx}
                  items={itemsQuery.data ?? []}
                  remove={() => remove(idx)}
                  register={createForm.register as unknown as UseFormRegister<PoLineFormValues>}
                  setValue={createForm.setValue as unknown as UseFormSetValue<PoLineFormValues>}
                  watch={createForm.watch as unknown as UseFormWatch<PoLineFormValues>}
                  errors={createForm.formState.errors.lineItems?.[idx]}
                />
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={() => append({ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 })}
            >
              Add row
            </Button>
            <p className="mt-3 text-body font-medium text-primary">Total: {formatCurrency(liveTotal)}</p>
            {createForm.formState.errors.lineItems && typeof createForm.formState.errors.lineItems.message === "string" ? (
              <p className="text-body text-danger">{createForm.formState.errors.lineItems.message}</p>
            ) : null}
          </div>

          {createMutation.isError ? (
            <p className="text-body text-danger">{getApiErrorMessage(createMutation.error)}</p>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Create
            </Button>
          </div>
        </form>
      </SlideOver>

      {/* Detail */}
      <SlideOver
        isOpen={Boolean(detailId)}
        onClose={() => {
          setDetailId(null);
          setEditDraftOpen(false);
        }}
        title={po ? `PO ${po.poNumber}` : "Purchase order"}
        className="max-w-[48rem]"
      >
        {detailQuery.isLoading ? (
          <Spinner />
        ) : detailQuery.isError ? (
          <p className="text-body text-danger">{getApiErrorMessage(detailQuery.error)}</p>
        ) : po ? (
          <PoDetailBody
            po={po}
            editDraftOpen={editDraftOpen}
            setEditDraftOpen={setEditDraftOpen}
            items={itemsQuery.data ?? []}
            onOpenCancel={() => setCancelPo(po)}
            onOpenReceipt={() => setReceiptPo(po)}
            sendMutation={sendMutation}
          />
        ) : null}
      </SlideOver>

      <Modal
        open={Boolean(cancelPo)}
        title="Cancel purchase order"
        dismissible={!cancelMutation.isPending}
        onClose={() => !cancelMutation.isPending && setCancelPo(null)}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setCancelPo(null)}>
              Back
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={cancelMutation.isPending}
              disabled={!cancelReason.trim()}
              onClick={() => cancelPo && cancelMutation.mutate({ id: cancelPo.id, reason: cancelReason.trim() })}
            >
              Confirm cancel
            </Button>
          </>
        }
      >
        <label className="flex flex-col gap-1">
          <span className="text-label text-muted">Reason (required)</span>
          <textarea
            className="min-h-[5rem] rounded-lg border border-border bg-surface px-3 py-2 text-body"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
        </label>
        {cancelMutation.isError ? (
          <p className="mt-2 text-body text-danger">{getApiErrorMessage(cancelMutation.error)}</p>
        ) : null}
      </Modal>

      {receiptPo ? (
        <ReceiptModal
          po={receiptPo}
          items={itemsQuery.data ?? []}
          onClose={() => setReceiptPo(null)}
          onSuccess={() => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(receiptPo.id) });
            void queryClient.invalidateQueries({
              predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
            });
            if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.items(outletId) });
            setReceiptPo(null);
          }}
        />
      ) : null}
    </div>
  );
}

function PoLineRow({
  index,
  items,
  remove,
  register,
  setValue,
  watch,
  errors,
}: {
  index: number;
  items: InventoryItemRow[];
  remove: () => void;
  register: UseFormRegister<PoLineFormValues>;
  setValue: UseFormSetValue<PoLineFormValues>;
  watch: UseFormWatch<PoLineFormValues>;
  errors?: { inventoryItemId?: { message?: string }; quantityOrdered?: { message?: string }; unitCost?: { message?: string } };
}) {
  const [q, setQ] = useState("");
  const itemId = watch(`lineItems.${index}.inventoryItemId`);
  const qty = watch(`lineItems.${index}.quantityOrdered`);
  const cost = watch(`lineItems.${index}.unitCost`);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return items.slice(0, 40);
    return items.filter((i) => i.name.toLowerCase().includes(t)).slice(0, 40);
  }, [items, q]);

  const lineTotal = (Number(qty) || 0) * (Number(cost) || 0);

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <span className="text-label text-muted">Line {index + 1}</span>
        <Button type="button" variant="ghost" size="sm" className="text-danger" onClick={remove}>
          Remove
        </Button>
      </div>
      <Input className="mb-2" placeholder="Search items…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-32 overflow-y-auto rounded border border-border">
        {filtered.map((it) => (
          <button
            key={it.id}
            type="button"
            className={cn(
              "block w-full px-2 py-1.5 text-left text-body hover:bg-surface",
              itemId === it.id && "bg-accent/10 font-medium",
            )}
            onClick={() => {
              setValue(`lineItems.${index}.inventoryItemId`, it.id, { shouldValidate: true });
              setQ(it.name);
            }}
          >
            {it.name} <span className="text-muted">({it.unit})</span>
          </button>
        ))}
      </div>
      {errors?.inventoryItemId ? (
        <p className="mt-1 text-body text-danger">{errors.inventoryItemId.message}</p>
      ) : null}
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <Input label="Quantity" type="number" step="0.001" {...register(`lineItems.${index}.quantityOrdered` as const)} />
        <Input label="Unit cost" type="number" step="0.01" {...register(`lineItems.${index}.unitCost` as const)} />
        <div className="flex flex-col justify-end">
          <span className="text-label text-muted">Line total</span>
          <span className="text-body font-medium tabular-nums">{formatCurrency(lineTotal)}</span>
        </div>
      </div>
      {errors?.quantityOrdered ? (
        <p className="text-body text-danger">{errors.quantityOrdered.message}</p>
      ) : null}
      {errors?.unitCost ? <p className="text-body text-danger">{errors.unitCost.message}</p> : null}
    </div>
  );
}

function DraftPoEditForm({
  po,
  items,
  onCancel,
  onDone,
}: {
  po: PurchaseOrderDetailResponse;
  items: InventoryItemRow[];
  onCancel: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm<PatchDraftValues>({
    resolver: zodResolver(patchDraftSchema),
    defaultValues: {
      notes: po.notes ?? "",
      expectedDeliveryDate: po.expectedDeliveryDate ? parseISO(po.expectedDeliveryDate) : null,
      lineItems: po.lineItems.map((l) => ({
        inventoryItemId: l.inventoryItemId,
        quantityOrdered: l.quantityOrdered,
        unitCost: l.unitCost,
      })),
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "lineItems" });
  const watched = form.watch("lineItems");
  const liveTotal = useMemo(
    () => (watched ?? []).reduce((s, l) => s + (Number(l.quantityOrdered) || 0) * (Number(l.unitCost) || 0), 0),
    [watched],
  );

  const patchMutation = useMutation({
    mutationFn: async (v: PatchDraftValues) => {
      await api.patch(`/inventory/purchase-orders/${po.id}`, {
        notes: v.notes?.trim() || null,
        expectedDeliveryDate: v.expectedDeliveryDate ? v.expectedDeliveryDate.toISOString() : null,
        lineItems: v.lineItems.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantityOrdered: l.quantityOrdered,
          unitCost: l.unitCost,
        })),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.purchaseOrderDetail(po.id) });
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "purchaseOrders",
      });
      emitToast("PO updated", "info");
      onDone();
    },
  });

  return (
    <form className="space-y-4 border-b border-border pb-4" onSubmit={form.handleSubmit((v) => patchMutation.mutate(v))}>
      <h3 className="text-body font-semibold text-primary">Edit draft</h3>
      <div>
        <span className="text-label uppercase tracking-wide text-muted">Expected delivery</span>
        <div className="mt-1">
          <DatePicker
            value={form.watch("expectedDeliveryDate") ?? null}
            onChange={(d) => form.setValue("expectedDeliveryDate", d, { shouldValidate: true })}
            placeholder="Select date"
          />
        </div>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-label uppercase tracking-wide text-muted">Notes</span>
        <textarea className="min-h-[4rem] rounded-lg border border-border bg-surface px-3 py-2 text-body" {...form.register("notes")} />
      </label>
      <div className="space-y-3">
        {fields.map((field, idx) => (
          <PoLineRow
            key={field.id}
            index={idx}
            items={items}
            remove={() => remove(idx)}
            register={form.register}
            setValue={form.setValue}
            watch={form.watch}
            errors={
              form.formState.errors.lineItems?.[idx] as
                | {
                    inventoryItemId?: { message?: string };
                    quantityOrdered?: { message?: string };
                    unitCost?: { message?: string };
                  }
                | undefined
            }
          />
        ))}
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={() => append({ inventoryItemId: "", quantityOrdered: 1, unitCost: 1 })}>
        Add row
      </Button>
      <p className="text-body font-medium">Total: {formatCurrency(liveTotal)}</p>
      {patchMutation.isError ? <p className="text-body text-danger">{getApiErrorMessage(patchMutation.error)}</p> : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel edit
        </Button>
        <Button type="submit" loading={patchMutation.isPending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

function PoDetailBody({
  po,
  editDraftOpen,
  setEditDraftOpen,
  items,
  onOpenCancel,
  onOpenReceipt,
  sendMutation,
}: {
  po: PurchaseOrderDetailResponse;
  editDraftOpen: boolean;
  setEditDraftOpen: (v: boolean) => void;
  items: InventoryItemRow[];
  onOpenCancel: () => void;
  onOpenReceipt: () => void;
  sendMutation: ReturnType<typeof useMutation<void, Error, string, unknown>>;
}) {
  const st = po.status;
  const showDraftActions = st === "draft";
  const showSentActions = st === "sent" || st === "partially_received";
  const readOnly = st === "received" || st === "cancelled" || st === "closed_with_variance";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={poBadgeVariant(st)} className={poBadgeClass(st)}>
          {po.statusBadge.label}
        </Badge>
        <span className="text-muted">Created {format(parseISO(po.createdAt), "dd MMM yyyy HH:mm")}</span>
      </div>
      <p className="text-body">
        <span className="text-muted">Supplier:</span>{" "}
        <span className="font-medium text-primary">{po.supplier.name}</span>
      </p>
      <p className="text-body text-muted">
        Expected delivery:{" "}
        {po.expectedDeliveryDate ? format(parseISO(po.expectedDeliveryDate), "dd MMM yyyy") : "—"}
      </p>
      <p className="text-body font-semibold">Total: {formatCurrency(po.totalAmount)}</p>

      {!readOnly && showDraftActions ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setEditDraftOpen(true)}>
            Edit PO
          </Button>
          <Button type="button" loading={sendMutation.isPending} onClick={() => sendMutation.mutate(po.id)}>
            Send to supplier
          </Button>
          <Button type="button" variant="ghost" className="text-danger" onClick={onOpenCancel}>
            Cancel PO
          </Button>
        </div>
      ) : null}

      {!readOnly && showSentActions && st === "sent" ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={onOpenReceipt}>
            Record receipt
          </Button>
          <Button type="button" variant="ghost" className="text-danger" onClick={onOpenCancel}>
            Cancel PO
          </Button>
        </div>
      ) : null}

      {!readOnly && st === "partially_received" ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={onOpenReceipt}>
            Record more receipts
          </Button>
        </div>
      ) : null}

      {editDraftOpen && st === "draft" ? (
        <DraftPoEditForm
          po={po}
          items={items}
          onCancel={() => setEditDraftOpen(false)}
          onDone={() => setEditDraftOpen(false)}
        />
      ) : null}

      <Table columnTemplate="minmax(140px,1.4fr) 72px minmax(72px,0.8fr) minmax(72px,0.8fr) minmax(72px,0.8fr) minmax(88px,1fr)">
        <TableRow header>
          <TableCell>Item</TableCell>
          <TableCell>Unit</TableCell>
          <TableCell className="text-right">Ordered</TableCell>
          <TableCell className="text-right">Received</TableCell>
          <TableCell className="text-right">Unit cost</TableCell>
          <TableCell className="text-right">Line total</TableCell>
        </TableRow>
        {po.lineItems.map((l) => {
          const full = l.quantityReceived >= l.quantityOrdered;
          const partial = l.quantityReceived > 0 && l.quantityReceived < l.quantityOrdered;
          return (
            <TableRow key={l.id}>
              <TableCell>{l.itemName}</TableCell>
              <TableCell className="text-muted">{l.unit}</TableCell>
              <TableCell className="text-right tabular-nums">{l.quantityOrdered}</TableCell>
              <TableCell
                className={cn(
                  "text-right tabular-nums font-medium",
                  full && "text-success",
                  partial && "text-warning",
                  l.quantityReceived === 0 && "text-muted",
                )}
              >
                {l.quantityReceived}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatCurrency(l.unitCost)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatCurrency(l.quantityOrdered * l.unitCost)}
              </TableCell>
            </TableRow>
          );
        })}
      </Table>

      <section>
        <h3 className="mb-2 text-body font-semibold text-primary">Receipt history</h3>
        {po.receiptHistory.length === 0 ? (
          <p className="text-muted">No receipts yet.</p>
        ) : (
          <ul className="space-y-2">
            {po.receiptHistory.map((r) => (
              <li key={r.batchId} className="rounded-lg border border-border bg-surface/40 px-3 py-2 text-body">
                <span className="font-medium">{format(parseISO(r.receivedAt), "dd MMM yyyy HH:mm")}</span>
                <span className="ml-2 text-muted">
                  {r.itemName} × {r.quantityReceived} @ {formatCurrency(r.unitCost)}
                </span>
                <span className="ml-2 text-muted">{r.receivedByName ?? "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ReceiptModal({
  po,
  items,
  onClose,
  onSuccess,
}: {
  po: PurchaseOrderDetailResponse;
  items: InventoryItemRow[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const trackByItemId = useMemo(() => new Map(items.map((i) => [i.id, i.trackExpiry])), [items]);
  const lineByLineId = useMemo(() => new Map(po.lineItems.map((l) => [l.id, l])), [po.lineItems]);
  const lines = po.lineItems.filter((l) => l.quantityReceived < l.quantityOrdered);
  const [rows, setRows] = useState(() =>
    lines.map((l) => ({
      lineItemId: l.id,
      itemName: l.itemName,
      unit: l.unit,
      ordered: l.quantityOrdered,
      already: l.quantityReceived,
      qtyNow: "",
      unitCost: String(l.unitCost),
      expiryDate: "",
      error: "" as string,
    })),
  );
  const [deliveryComplete, setDeliveryComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  const summary = useMemo(() => {
    return rows.reduce((s, r) => {
      const q = parseFloat(r.qtyNow);
      const c = parseFloat(r.unitCost);
      if (!Number.isFinite(q) || !Number.isFinite(c) || q <= 0) return s;
      return s + q * c;
    }, 0);
  }, [rows]);

  const submit = async () => {
    setSubmitErr(null);
    let ok = true;
    const next = rows.map((r) => {
      const max = r.ordered - r.already;
      const q = parseFloat(r.qtyNow);
      if (!r.qtyNow.trim()) return { ...r, error: "" };
      if (!Number.isFinite(q) || q <= 0) {
        ok = false;
        return { ...r, error: "Enter a positive quantity" };
      }
      if (q > max + 1e-9) {
        ok = false;
        return { ...r, error: `Max ${max}` };
      }
      return { ...r, error: "" };
    });
    setRows(next);
    if (!ok) return;

    const receivedItems = next
      .filter((r) => r.qtyNow.trim() && parseFloat(r.qtyNow) > 0)
      .map((r) => {
        const invId = lineByLineId.get(r.lineItemId)?.inventoryItemId;
        const track = invId ? trackByItemId.get(invId) : false;
        return {
          lineItemId: r.lineItemId,
          quantityReceived: parseFloat(r.qtyNow),
          unitCost: parseFloat(r.unitCost) || 0,
          expiryDate: track && r.expiryDate ? r.expiryDate : null,
        };
      });

    if (receivedItems.length === 0) {
      setSubmitErr("Enter at least one quantity to receive.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/inventory/purchase-orders/${po.id}/receive`, {
        receivedItems,
        deliveryComplete,
      });
      emitToast(
        `Stock received — ${receivedItems
          .map((x) => {
            const name = lineByLineId.get(x.lineItemId)?.itemName ?? "Item";
            return `${name} (${x.quantityReceived})`;
          })
          .join(", ")}`,
        "info",
      );
      onSuccess();
    } catch (e) {
      setSubmitErr(getApiErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      title={`Record stock receipt — ${po.poNumber}`}
      dismissible={!submitting}
      onClose={submitting ? undefined : onClose}
      className="max-w-lg"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Close
          </Button>
          <Button type="button" loading={submitting} onClick={() => void submit()}>
            Submit receipt
          </Button>
        </>
      }
    >
      <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
        {lines.length === 0 ? (
          <p className="text-muted">All lines fully received.</p>
        ) : (
          rows.map((r, i) => {
            const invId = lineByLineId.get(r.lineItemId)?.inventoryItemId;
            const track = invId ? trackByItemId.get(invId) : false;
            return (
              <div key={r.lineItemId} className="rounded-lg border border-border p-3">
                <p className="font-medium text-primary">
                  {r.itemName} <span className="text-muted">({r.unit})</span>
                </p>
                <p className="text-label text-muted">
                  Ordered {r.ordered} · Already received {r.already}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Input
                    label="Qty now"
                    type="number"
                    step="0.001"
                    value={r.qtyNow}
                    onChange={(e) => {
                      const v = e.target.value;
                      setRows((prev) => prev.map((x, j) => (j === i ? { ...x, qtyNow: v, error: "" } : x)));
                    }}
                  />
                  <Input
                    label="Unit cost"
                    type="number"
                    step="0.01"
                    value={r.unitCost}
                    onChange={(e) => {
                      const v = e.target.value;
                      setRows((prev) => prev.map((x, j) => (j === i ? { ...x, unitCost: v } : x)));
                    }}
                  />
                </div>
                {track ? (
                  <Input
                    className="mt-2"
                    label="Expiry date"
                    type="date"
                    value={r.expiryDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setRows((prev) => prev.map((x, j) => (j === i ? { ...x, expiryDate: v } : x)));
                    }}
                  />
                ) : null}
                {r.error ? <p className="mt-1 text-body text-danger">{r.error}</p> : null}
              </div>
            );
          })
        )}
      </div>
      <label className="mt-3 flex items-center gap-2 text-body">
        <input type="checkbox" checked={deliveryComplete} onChange={(e) => setDeliveryComplete(e.target.checked)} />
        Mark supplier delivery complete (short shipments → closed with variance)
      </label>
      <p className="mt-2 text-body font-medium">Total value receiving: {formatCurrency(summary)}</p>
      {submitErr ? <p className="mt-2 text-body text-danger">{submitErr}</p> : null}
    </Modal>
  );
}
