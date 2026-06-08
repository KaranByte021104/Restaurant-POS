import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { VALID_GST_SLABS } from "@pos/shared";
import { Button } from "../../components/ui/Button";
import { SlideOver } from "../../components/ui/SlideOver";
import { Badge } from "../../components/ui/Badge";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Toggle } from "../../components/ui/Toggle";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type TaxGroupRow = {
  id: string;
  name: string;
  totalRate: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  isInclusive: boolean;
  isActive: boolean;
  linkedItemCount: number;
};

function ratesForSlab(slab: number) {
  const half = slab / 2;
  return { cgstRate: half, sgstRate: half, igstRate: slab };
}

const COLS = "minmax(0,1.4fr) 88px 72px 72px 72px 100px 88px 100px 120px";

export function TaxesSettingsPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageMenu");

  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState<TaxGroupRow | null>(null);
  const [name, setName] = useState("");
  const [slab, setSlab] = useState<number>(18);
  const [isInclusive, setIsInclusive] = useState(false);
  const [deleteErr, setDeleteErr] = useState<Record<string, string>>({});

  const listQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.taxGroups(outletId) : ["taxGroups", "none"],
    queryFn: async () => {
      const res = await api.get<TaxGroupRow[]>("/settings/taxes");
      return res.data;
    },
    enabled: Boolean(outletId && canManage),
  });

  const createMutation = useMutation({
    mutationFn: async (body: {
      name: string;
      cgstRate: number;
      sgstRate: number;
      igstRate: number;
      isInclusive: boolean;
    }) => {
      const res = await api.post<TaxGroupRow>("/settings/taxes", body);
      return res.data;
    },
    onSuccess: async () => {
      if (outletId) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.settings.taxGroups(outletId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
      }
      emitToast("Tax group saved.", "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const patchMutation = useMutation({
    mutationFn: async (p: { id: string; body: Record<string, unknown> }) => {
      const res = await api.patch<TaxGroupRow>(`/settings/taxes/${p.id}`, p.body);
      return res.data;
    },
    onSuccess: async () => {
      if (outletId) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.settings.taxGroups(outletId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
      }
      emitToast("Tax group updated.", "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/settings/taxes/${id}`);
    },
    onSuccess: async (_, id) => {
      setDeleteErr((s) => {
        const n = { ...s };
        delete n[id];
        return n;
      });
      if (outletId) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.settings.taxGroups(outletId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
      }
      emitToast("Tax group deactivated.", "info");
    },
    onError: (e, id) => {
      const msg = getApiErrorMessage(e);
      setDeleteErr((s) => ({ ...s, [id]: msg }));
    },
  });

  const closePanel = () => {
    setPanelOpen(false);
    setEditing(null);
    setName("");
    setSlab(18);
    setIsInclusive(false);
  };

  const openCreate = () => {
    setEditing(null);
    setName("");
    setSlab(18);
    setIsInclusive(false);
    setPanelOpen(true);
  };

  const openEdit = (row: TaxGroupRow) => {
    setEditing(row);
    setName(row.name);
    const match = (VALID_GST_SLABS as readonly number[]).find((s) => Math.abs(s - row.totalRate) < 0.01);
    setSlab(match ?? row.totalRate);
    setIsInclusive(row.isInclusive);
    setPanelOpen(true);
  };

  const derived = useMemo(() => ratesForSlab(slab), [slab]);

  const submit = () => {
    if (!name.trim()) {
      emitToast("Enter a name.", "info");
      return;
    }
    const body = {
      name: name.trim(),
      cgstRate: derived.cgstRate,
      sgstRate: derived.sgstRate,
      igstRate: derived.igstRate,
      isInclusive,
    };
    if (editing) {
      patchMutation.mutate({ id: editing.id, body });
    } else {
      createMutation.mutate(body);
    }
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet.</p>;
  }
  if (!canManage) {
    return <p className="text-body text-muted">You don&apos;t have permission to manage tax groups.</p>;
  }

  const rows = listQuery.data ?? [];
  const busy = createMutation.isPending || patchMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Tax groups</h1>
          <p className="mt-1 text-body text-muted">GST slabs for menu pricing and billing.</p>
        </div>
        <Button type="button" onClick={openCreate}>
          Add tax group
        </Button>
      </div>

      {listQuery.isLoading ? (
        <p className="text-muted">Loading…</p>
      ) : listQuery.isError ? (
        <p className="text-danger">Could not load tax groups.</p>
      ) : (
        <Table columnTemplate={COLS} className="text-body">
          <TableRow header>
            <TableCell>Name</TableCell>
            <TableCell>Total</TableCell>
            <TableCell>CGST</TableCell>
            <TableCell>SGST</TableCell>
            <TableCell>IGST</TableCell>
            <TableCell>Inclusive</TableCell>
            <TableCell>Linked</TableCell>
            <TableCell>Status</TableCell>
            <TableCell className="text-right">
              <span className="sr-only">Actions</span>
            </TableCell>
          </TableRow>
          {rows.map((g) => (
            <TableRow key={g.id}>
              <TableCell className="font-medium text-primary">{g.name}</TableCell>
              <TableCell>{g.totalRate}%</TableCell>
              <TableCell>{g.cgstRate}%</TableCell>
              <TableCell>{g.sgstRate}%</TableCell>
              <TableCell>{g.igstRate}%</TableCell>
              <TableCell>
                {g.isInclusive ? (
                  <Badge variant="neutral">Inclusive</Badge>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </TableCell>
              <TableCell>{g.linkedItemCount}</TableCell>
              <TableCell>
                <Badge variant={g.isActive ? "success" : "neutral"}>
                  {g.isActive ? "Active" : "Inactive"}
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex flex-col items-end gap-1">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" size="sm" variant="secondary" onClick={() => openEdit(g)}>
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-danger"
                      loading={deleteMutation.isPending && deleteMutation.variables === g.id}
                      onClick={() => {
                        setDeleteErr((s) => {
                          const n = { ...s };
                          delete n[g.id];
                          return n;
                        });
                        deleteMutation.mutate(g.id);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                  {deleteErr[g.id] ? (
                    <p className="max-w-[220px] text-left text-label text-danger">
                      Cannot delete — reassign items first.{" "}
                      <Link
                        to={`/app/products?taxGroup=${encodeURIComponent(g.id)}`}
                        className="font-medium text-accent underline"
                      >
                        View items
                      </Link>
                    </p>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </Table>
      )}

      <SlideOver
        isOpen={panelOpen}
        onClose={closePanel}
        title={editing ? "Edit tax group" : "Add tax group"}
      >
        {editing ? (
          <p className="mb-4 rounded-lg border border-border bg-surface/60 p-3 text-body text-primary">
            Used by <strong>{editing.linkedItemCount}</strong> active menu items — rate changes apply to future
            orders only.
          </p>
        ) : null}
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-label text-muted">Name</span>
            <input
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='e.g. GST 18%'
            />
          </label>

          <div>
            <span className="mb-2 block text-label text-muted">GST slab</span>
            <div className="flex flex-wrap gap-2">
              {(VALID_GST_SLABS as readonly number[]).map((s) => (
                <Button
                  key={s}
                  type="button"
                  size="sm"
                  variant={slab === s ? "primary" : "secondary"}
                  onClick={() => setSlab(s)}
                >
                  {s}%
                </Button>
              ))}
            </div>
            <p className="mt-3 rounded-lg border border-border bg-surface/40 p-3 text-label text-muted">
              CGST {derived.cgstRate}% + SGST {derived.sgstRate}% = {slab}% · IGST {derived.igstRate}%
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
            <div>
              <p className="text-body font-medium text-primary">Tax inclusive pricing</p>
              <p className="text-label text-muted">
                Prices already include tax. Tax will be back-calculated from the item price.
              </p>
            </div>
            <Toggle checked={isInclusive} onChange={setIsInclusive} aria-label="Tax inclusive pricing" />
          </div>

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
