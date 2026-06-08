import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { MoreHorizontal, Pencil, Plus, UserX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DropdownMenu } from "../../components/ui/DropdownMenu";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { GSTIN_REGEX } from "../../lib/gstin";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
import type { SupplierDetailResponse, SupplierRow } from "../../types/inventory";

const COLS =
  "minmax(150px,1.5fr) minmax(120px,1fr) minmax(110px,1fr) minmax(170px,1.4fr) minmax(120px,1fr) minmax(120px,1fr) 88px 76px";
const PAYMENT_TERMS_PRESETS = ["Net 30", "Net 15", "COD", "Advance"] as const;

const supplierSchema = z.object({
  name: z.string().min(1, "Name is required"),
  contactName: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  gstin: z
    .string()
    .optional()
    .refine((v) => !v || v.length === 0 || (v.length === 15 && GSTIN_REGEX.test(v.toUpperCase())), {
      message: "GSTIN must be 15 characters in valid format",
    }),
  paymentTerms: z.string().optional(),
});

type SupplierFormValues = z.infer<typeof supplierSchema>;

function poStatusVariant(status: string): "neutral" | "success" | "warning" | "danger" {
  if (status === "received") return "success";
  if (status === "cancelled") return "neutral";
  if (status === "sent" || status === "draft") return "warning";
  if (status === "partially_received" || status === "closed_with_variance") return "warning";
  return "neutral";
}

export function InventorySuppliersPage() {
  const merchantId = useAuthStore((s) => s.user?.merchant_id);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deactivateRow, setDeactivateRow] = useState<SupplierRow | null>(null);

  const listQuery = useQuery({
    queryKey: merchantId ? queryKeys.inventory.suppliers(merchantId, search.trim()) : ["inventory", "suppliers", "none"],
    queryFn: async () => {
      const res = await api.get<SupplierRow[]>("/inventory/suppliers", {
        params: search.trim() ? { search: search.trim() } : {},
      });
      return res.data;
    },
    enabled: Boolean(merchantId),
  });

  const detailQuery = useQuery({
    queryKey: editingId ? queryKeys.inventory.supplierDetail(editingId) : ["inventory", "supplier", "none"],
    queryFn: async () => {
      const res = await api.get<SupplierDetailResponse>(`/inventory/suppliers/${editingId}`);
      return res.data;
    },
    enabled: Boolean(editingId && panelOpen),
  });

  const form = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: "",
      contactName: "",
      phone: "",
      email: "",
      address: "",
      gstin: "",
      paymentTerms: "",
    },
  });

  useEffect(() => {
    const d = detailQuery.data;
    if (!d || !panelOpen) return;
    form.reset({
      name: d.name,
      contactName: d.contactName ?? "",
      phone: d.phone ?? "",
      email: d.email ?? "",
      address: d.address ?? "",
      gstin: d.gstin ?? "",
      paymentTerms: d.paymentTerms ?? "",
    });
  }, [detailQuery.data, panelOpen, form]);

  const openCreate = () => {
    setEditingId(null);
    form.reset({
      name: "",
      contactName: "",
      phone: "",
      email: "",
      address: "",
      gstin: "",
      paymentTerms: "",
    });
    setPanelOpen(true);
  };

  const openEdit = (id: string) => {
    setEditingId(id);
    setPanelOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (v: SupplierFormValues) => {
      const body = {
        name: v.name.trim(),
        contactName: v.contactName?.trim() || null,
        phone: v.phone?.trim() || null,
        email: v.email?.trim() || null,
        address: v.address?.trim() || null,
        gstin: v.gstin?.trim().toUpperCase() || null,
        paymentTerms: v.paymentTerms?.trim() || null,
      };
      if (editingId) {
        await api.patch(`/inventory/suppliers/${editingId}`, body);
      } else {
        await api.post("/inventory/suppliers", body);
      }
    },
    onSuccess: () => {
      if (merchantId) {
        void queryClient.invalidateQueries({
          predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "suppliers" && q.queryKey[2] === merchantId,
        });
      }
      if (editingId) void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.supplierDetail(editingId) });
      emitToast(editingId ? "Supplier updated" : "Supplier created", "info");
      setPanelOpen(false);
      setEditingId(null);
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/inventory/suppliers/${id}`);
    },
    onSuccess: () => {
      if (merchantId) {
        void queryClient.invalidateQueries({
          predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "suppliers" && q.queryKey[2] === merchantId,
        });
      }
      emitToast("Supplier deactivated", "info");
      setDeactivateRow(null);
    },
  });

  const history = useMemo(() => (detailQuery.data?.purchaseOrders ?? []).slice(0, 10), [detailQuery.data]);

  const onConfirmDeactivate = () => {
    if (!deactivateRow) return;
    if (deactivateRow.activeOrderCount > 0) {
      emitToast("This supplier has open purchase orders. Close or cancel them first.", "error");
      setDeactivateRow(null);
      return;
    }
    deactivateMutation.mutate(deactivateRow.id);
  };

  const exportCsv = () => {
    const rows = listQuery.data ?? [];
    const header = ["Supplier name", "Contact", "Phone", "Email", "GST number", "Payment terms", "Active orders"];
    const csvRows = rows.map((r) =>
      [
        JSON.stringify(r.name),
        JSON.stringify(r.contactName ?? ""),
        JSON.stringify(r.phone ?? ""),
        JSON.stringify(r.email ?? ""),
        JSON.stringify(r.gstin ?? ""),
        JSON.stringify(r.paymentTerms ?? ""),
        r.activeOrderCount,
      ].join(","),
    );
    const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
    downloadFile(blob, `inventory-suppliers-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search suppliers…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={exportCsv}>
            Export CSV
          </Button>
          <Button type="button" onClick={openCreate} className="gap-2">
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            Add supplier
          </Button>
        </div>
      </div>

      {listQuery.isLoading ? (
        <Spinner />
      ) : listQuery.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(listQuery.error)}</p>
      ) : (
          <Table columnTemplate={COLS} className="overflow-x-hidden overflow-y-visible">
          <TableRow header>
            <TableCell>Supplier name</TableCell>
            <TableCell>Contact</TableCell>
            <TableCell>Phone</TableCell>
            <TableCell>Email</TableCell>
            <TableCell>GST number</TableCell>
            <TableCell>Payment terms</TableCell>
            <TableCell>Active orders</TableCell>
            <TableCell className="text-right">Actions</TableCell>
          </TableRow>
          {(listQuery.data?.length ?? 0) === 0 ? (
            <TableRow>
              <TableCell className="py-8 text-center text-muted" style={{ gridColumn: "1 / -1" }}>
                No suppliers yet.
              </TableCell>
            </TableRow>
          ) : (
            listQuery.data!.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <button
                    type="button"
                    className="font-medium text-accent hover:underline"
                    onClick={() => openEdit(row.id)}
                  >
                    {row.name}
                  </button>
                </TableCell>
                <TableCell className="truncate text-muted" title={row.contactName ?? "—"}>
                  {row.contactName ?? "—"}
                </TableCell>
                <TableCell className="truncate text-muted" title={row.phone ?? "—"}>
                  {row.phone ?? "—"}
                </TableCell>
                <TableCell className="truncate text-muted" title={row.email ?? "—"}>
                  {row.email ?? "—"}
                </TableCell>
                <TableCell className="truncate text-muted" title={row.gstin ?? "—"}>
                  {row.gstin ?? "—"}
                </TableCell>
                <TableCell className="truncate text-muted" title={row.paymentTerms ?? ""}>
                  {row.paymentTerms ?? "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={row.activeOrderCount > 0 ? "warning" : "neutral"}>{row.activeOrderCount}</Badge>
                </TableCell>
                <TableCell className="px-2 text-right">
                  <DropdownMenu
                    trigger={<MoreHorizontal className="h-4 w-4" strokeWidth={1.75} />}
                    items={[
                      {
                        label: "Edit",
                        icon: <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden />,
                        onClick: () => openEdit(row.id),
                      },
                      {
                        label: "Deactivate supplier…",
                        icon: <UserX className="h-4 w-4" strokeWidth={1.75} aria-hidden />,
                        destructive: true,
                        onClick: () => setDeactivateRow(row),
                      },
                    ]}
                  />
                </TableCell>
              </TableRow>
            ))
          )}
          </Table>
      )}

      <SlideOver
        isOpen={panelOpen}
        onClose={() => {
          setPanelOpen(false);
          setEditingId(null);
        }}
        title={editingId ? "Edit supplier" : "Add supplier"}
      >
        <form className="space-y-4" onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}>
          <Input label="Name" {...form.register("name")} error={form.formState.errors.name?.message} />
          <Input label="Contact name" {...form.register("contactName")} />
          <Input label="Phone" {...form.register("phone")} />
          <Input label="Email" type="email" {...form.register("email")} />
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-muted">Address</span>
            <textarea
              className="min-h-[5rem] rounded-lg border border-border bg-surface px-3 py-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-accent"
              {...form.register("address")}
            />
          </label>
          <Input
            label="GST number"
            placeholder="15-character GSTIN"
            {...form.register("gstin")}
            error={form.formState.errors.gstin?.message as string | undefined}
          />
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-muted">Payment terms</span>
            <select
              className="h-9 rounded-lg border border-border bg-card px-3 text-body"
              value={form.watch("paymentTerms") ?? ""}
              onChange={(e) => form.setValue("paymentTerms", e.target.value)}
            >
              <option value="">—</option>
              {PAYMENT_TERMS_PRESETS.map((term) => (
                <option key={term} value={term}>
                  {term}
                </option>
              ))}
            </select>
          </label>

          {editingId && detailQuery.isLoading ? (
            <Spinner />
          ) : editingId && detailQuery.data ? (
            <section className="border-t border-border pt-4">
              <h3 className="mb-2 text-body font-semibold text-primary">Purchase history</h3>
              <ul className="space-y-2 text-body">
                {history.length === 0 ? (
                  <li className="text-muted">No purchase orders yet.</li>
                ) : (
                  history.map((po) => (
                    <li
                      key={po.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface/50 px-3 py-2"
                    >
                      <Link
                        to="/app/inventory/purchase-orders"
                        state={{ openPoId: po.id }}
                        className="font-medium text-accent hover:underline"
                        onClick={() => setPanelOpen(false)}
                      >
                        {po.poNumber}
                      </Link>
                      <span className="text-muted">{format(parseISO(po.createdAt), "dd MMM yyyy")}</span>
                      <Badge variant={poStatusVariant(po.status)}>{po.status.replace(/_/g, " ")}</Badge>
                      <span className="tabular-nums text-primary">{po.totalAmount.toFixed(2)}</span>
                    </li>
                  ))
                )}
              </ul>
            </section>
          ) : null}

          {saveMutation.isError ? (
            <p className="text-body text-danger">{getApiErrorMessage(saveMutation.error)}</p>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={() => setPanelOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              Save
            </Button>
          </div>
        </form>
      </SlideOver>

      <Modal
        open={Boolean(deactivateRow)}
        title="Deactivate supplier?"
        dismissible={!deactivateMutation.isPending}
        onClose={() => !deactivateMutation.isPending && setDeactivateRow(null)}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setDeactivateRow(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={deactivateMutation.isPending}
              onClick={onConfirmDeactivate}
            >
              Confirm deactivate
            </Button>
          </>
        }
      >
        <p className="text-body text-muted">
          {deactivateRow?.name ?? ""} will be hidden from active lists. This cannot be undone from the UI.
        </p>
        {deactivateMutation.isError ? (
          <p className="mt-2 text-body text-danger">{getApiErrorMessage(deactivateMutation.error)}</p>
        ) : null}
      </Modal>
    </div>
  );
}
