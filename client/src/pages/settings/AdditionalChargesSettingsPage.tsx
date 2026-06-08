import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { SlideOver } from "../../components/ui/SlideOver";
import { Badge } from "../../components/ui/Badge";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Toggle } from "../../components/ui/Toggle";
import { Input } from "../../components/ui/Input";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type ChargeRow = {
  id: string;
  name: string;
  chargeType: "percentage" | "flat";
  chargeValue: number;
  appliesTo: "all" | "dine_in" | "takeaway" | "delivery";
  isTaxable: boolean;
  taxGroupId: string | null;
  taxGroupName: string | null;
  isActive: boolean;
  sortOrder: number;
};

type TaxGroupOpt = { id: string; name: string; totalRate: number; isActive: boolean };

const COLS = "minmax(0,1.3fr) 110px minmax(0,0.9fr) 120px minmax(0,1.1fr) minmax(100px,1fr) minmax(140px,1.2fr)";

function appliesLabel(a: ChargeRow["appliesTo"]) {
  if (a === "all") return "All";
  if (a === "dine_in") return "Dine-In";
  if (a === "takeaway") return "Takeaway";
  return "Delivery";
}

export function AdditionalChargesSettingsPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageMenu");

  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState<ChargeRow | null>(null);
  const [name, setName] = useState("");
  const [chargeType, setChargeType] = useState<"percentage" | "flat">("percentage");
  const [chargeValue, setChargeValue] = useState("");
  const [appliesTo, setAppliesTo] = useState<ChargeRow["appliesTo"]>("all");
  const [isTaxable, setIsTaxable] = useState(false);
  const [taxGroupId, setTaxGroupId] = useState<string>("");

  const listQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.additionalCharges(outletId) : ["additionalCharges", "none"],
    queryFn: async () => {
      const res = await api.get<ChargeRow[]>("/settings/additional-charges");
      return res.data;
    },
    enabled: Boolean(outletId && canManage),
  });

  const taxGroupsQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.taxGroups(outletId) : ["taxGroups", "none"],
    queryFn: async () => {
      const res = await api.get<TaxGroupOpt[]>("/settings/taxes");
      return res.data.filter((g) => g.isActive);
    },
    enabled: Boolean(outletId && canManage),
  });

  const invalidate = async () => {
    if (outletId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.additionalCharges(outletId) });
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      await queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
    }
  };

  const createMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await api.post<ChargeRow>("/settings/additional-charges", body);
      return res.data;
    },
    onSuccess: async () => {
      await invalidate();
      emitToast("Charge created.", "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const patchMutation = useMutation({
    mutationFn: async (p: { id: string; body: Record<string, unknown> }) => {
      const res = await api.patch<ChargeRow>(`/settings/additional-charges/${p.id}`, p.body);
      return res.data;
    },
    onSuccess: async () => {
      await invalidate();
      emitToast("Charge updated.", "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const toggleMutation = useMutation({
    mutationFn: async (p: { id: string; isActive: boolean }) => {
      await api.patch(`/settings/additional-charges/${p.id}`, { isActive: p.isActive });
    },
    onMutate: async ({ id, isActive }) => {
      if (!outletId) return;
      await queryClient.cancelQueries({ queryKey: queryKeys.settings.additionalCharges(outletId) });
      const prev = queryClient.getQueryData<ChargeRow[]>(queryKeys.settings.additionalCharges(outletId));
      queryClient.setQueryData<ChargeRow[]>(queryKeys.settings.additionalCharges(outletId), (old) =>
        (old ?? []).map((r) => (r.id === id ? { ...r, isActive } : r)),
      );
      return { prev };
    },
    onError: (e, _p, ctx) => {
      if (outletId && ctx?.prev) {
        queryClient.setQueryData(queryKeys.settings.additionalCharges(outletId), ctx.prev);
      }
      emitToast(getApiErrorMessage(e));
    },
    onSettled: () => void invalidate(),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/settings/additional-charges/${id}`);
    },
    onSuccess: async () => {
      await invalidate();
      emitToast("Charge removed.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const closePanel = () => {
    setPanelOpen(false);
    setEditing(null);
    setName("");
    setChargeType("percentage");
    setChargeValue("");
    setAppliesTo("all");
    setIsTaxable(false);
    setTaxGroupId("");
  };

  const openCreate = () => {
    setEditing(null);
    closePanel();
    setPanelOpen(true);
  };

  const openEdit = (row: ChargeRow) => {
    setEditing(row);
    setName(row.name);
    setChargeType(row.chargeType);
    setChargeValue(String(row.chargeValue));
    setAppliesTo(row.appliesTo);
    setIsTaxable(row.isTaxable);
    setTaxGroupId(row.taxGroupId ?? "");
    setPanelOpen(true);
  };

  const submit = () => {
    const val = parseFloat(chargeValue);
    if (!name.trim() || !Number.isFinite(val) || val <= 0) {
      emitToast("Enter a valid name and value.", "info");
      return;
    }
    if (isTaxable && !taxGroupId) {
      emitToast("Select a tax group for taxable charges.", "info");
      return;
    }
    const body = {
      name: name.trim(),
      chargeType,
      chargeValue: val,
      appliesTo,
      isTaxable,
      taxGroupId: isTaxable ? taxGroupId : null,
    };
    if (editing) {
      patchMutation.mutate({ id: editing.id, body });
    } else {
      createMutation.mutate(body);
    }
  };

  const confirmDelete = (row: ChargeRow) => {
    if (!window.confirm(`Remove charge “${row.name}”?`)) return;
    deleteMutation.mutate(row.id);
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet.</p>;
  }
  if (!canManage) {
    return <p className="text-body text-muted">You don&apos;t have permission.</p>;
  }

  const rows = listQuery.data ?? [];
  const busy = createMutation.isPending || patchMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Additional charges</h1>
          <p className="mt-1 text-body text-muted">Service charge, packaging, and other bill add-ons.</p>
        </div>
        <Button type="button" onClick={openCreate}>
          Add charge
        </Button>
      </div>

      {listQuery.isLoading ? (
        <p className="text-muted">Loading…</p>
      ) : listQuery.isError ? (
        <p className="text-danger">Could not load charges.</p>
      ) : (
        <Table columnTemplate={COLS} className="text-body">
          <TableRow header>
            <TableCell>Name</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Value</TableCell>
            <TableCell>Applies to</TableCell>
            <TableCell>Taxable</TableCell>
            <TableCell>Active</TableCell>
            <TableCell className="text-right">Actions</TableCell>
          </TableRow>
          {rows.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium text-primary">{c.name}</TableCell>
              <TableCell>
                <Badge variant="neutral">{c.chargeType === "percentage" ? "Percentage" : "Flat"}</Badge>
              </TableCell>
              <TableCell>
                {c.chargeType === "percentage" ? `${c.chargeValue}%` : formatCurrency(c.chargeValue)}
              </TableCell>
              <TableCell>
                <Badge variant="neutral">{appliesLabel(c.appliesTo)}</Badge>
              </TableCell>
              <TableCell>
                {c.isTaxable ? (
                  <span className="text-body text-primary">
                    Yes{c.taxGroupName ? ` · ${c.taxGroupName}` : ""}
                  </span>
                ) : (
                  <span className="text-muted">No</span>
                )}
              </TableCell>
              <TableCell>
                <Toggle
                  checked={c.isActive}
                  disabled={toggleMutation.isPending}
                  aria-label={`${c.name} active`}
                  onChange={(on) => toggleMutation.mutate({ id: c.id, isActive: on })}
                />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => openEdit(c)}>
                    Edit
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => confirmDelete(c)}>
                    Delete
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </Table>
      )}

      <SlideOver isOpen={panelOpen} onClose={closePanel} title={editing ? "Edit charge" : "Add charge"}>
        <div className="space-y-4">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Service charge" />

          <div>
            <span className="mb-2 block text-label text-muted">Type</span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={chargeType === "percentage" ? "primary" : "secondary"}
                onClick={() => setChargeType("percentage")}
              >
                Percentage
              </Button>
              <Button
                type="button"
                size="sm"
                variant={chargeType === "flat" ? "primary" : "secondary"}
                onClick={() => setChargeType("flat")}
              >
                Flat amount
              </Button>
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-label text-muted">
              {chargeType === "percentage" ? "Value (%)" : "Amount (₹)"}
            </span>
            <div className="relative">
              {chargeType === "flat" ? (
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">₹</span>
              ) : null}
              <input
                className={`w-full rounded-lg border border-border bg-card py-2 text-body text-primary ${chargeType === "flat" ? "pl-8 pr-3" : "px-3 pr-8"}`}
                inputMode="decimal"
                value={chargeValue}
                onChange={(e) => setChargeValue(e.target.value)}
              />
              {chargeType === "percentage" ? (
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted">%</span>
              ) : null}
            </div>
          </label>

          <div>
            <span className="mb-2 block text-label text-muted">Applies to</span>
            <div className="flex flex-wrap gap-2">
              {(["all", "dine_in", "takeaway", "delivery"] as const).map((a) => (
                <Button
                  key={a}
                  type="button"
                  size="sm"
                  variant={appliesTo === a ? "primary" : "secondary"}
                  onClick={() => setAppliesTo(a)}
                >
                  {appliesLabel(a)}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
            <p className="text-body font-medium text-primary">Taxable</p>
            <Toggle checked={isTaxable} onChange={setIsTaxable} aria-label="Taxable charge" />
          </div>

          {isTaxable ? (
            <label className="block">
              <span className="mb-1 block text-label text-muted">Tax group</span>
              <select
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary"
                value={taxGroupId}
                onChange={(e) => setTaxGroupId(e.target.value)}
              >
                <option value="">Select…</option>
                {(taxGroupsQuery.data ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.totalRate}%)
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={closePanel}>
              Cancel
            </Button>
            <Button type="button" onClick={submit} loading={busy}>
              {editing ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      </SlideOver>
    </div>
  );
}
