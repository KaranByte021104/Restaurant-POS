import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { Badge } from "../../components/ui/Badge";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useMenuRealtime } from "../../hooks/useMenuRealtime";

type AddonRow = {
  id: string;
  name: string;
  selectionType: string;
  minSelections: number;
  maxSelections: number;
  isRequired: boolean;
  items: Array<{ id: string; name: string; price: number; sortOrder: number }>;
};

type ItemDraft = { clientKey: string; id?: string; name: string; price: string };

const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export function AddonsPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageMenu");

  useMenuRealtime(outletId);

  const [openId, setOpenId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [selectionType, setSelectionType] = useState<"single" | "multiple">("single");
  const [minSel, setMinSel] = useState("0");
  const [maxSel, setMaxSel] = useState("1");
  const [isRequired, setIsRequired] = useState(false);
  const [items, setItems] = useState<ItemDraft[]>([{ clientKey: newKey(), name: "", price: "0" }]);
  const [formError, setFormError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: outletId ? queryKeys.menu.addonGroups(outletId) : ["menu", "addonGroups", "none"],
    queryFn: async () => {
      const res = await api.get<AddonRow[]>("/menu/addon-groups");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setSelectionType("single");
    setMinSel("0");
    setMaxSel("1");
    setIsRequired(false);
    setItems([{ clientKey: newKey(), name: "", price: "0" }]);
    setFormError(null);
  };

  const loadEdit = (g: AddonRow) => {
    setEditingId(g.id);
    setName(g.name);
    setSelectionType(g.selectionType === "multiple" ? "multiple" : "single");
    setMinSel(String(g.minSelections));
    setMaxSel(String(g.maxSelections));
    setIsRequired(g.isRequired);
    setItems(
      g.items.map((it) => ({
        clientKey: it.id,
        id: it.id,
        name: it.name,
        price: String(it.price),
      })),
    );
    setShowForm(true);
    setFormError(null);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedItems = items.map((it, i) => {
        const price = Number(it.price);
        if (!it.name.trim() || Number.isNaN(price) || price < 0) throw new Error("Each addon needs a name and valid price.");
        return {
          ...(it.id ? { id: it.id } : {}),
          name: it.name.trim(),
          price,
          sortOrder: i,
        };
      });
      const body = {
        name: name.trim(),
        selectionType,
        minSelections: Number(minSel) || 0,
        maxSelections: Number(maxSel) || 0,
        isRequired,
        items: parsedItems,
      };
      if (editingId) {
        await api.patch(`/menu/addon-groups/${editingId}`, body);
      } else {
        await api.post("/menu/addon-groups", body);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["menu"] });
      setShowForm(false);
      resetForm();
    },
    onError: (e) => setFormError(getApiErrorMessage(e)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/menu/addon-groups/${id}`);
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["menu"] }),
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  if (!outletId) return <p className="text-body text-muted">Outlet required.</p>;

  const groups = q.data ?? [];

  return (
    <div className="space-y-6">
      <Link to="/app/products" className="inline-flex items-center gap-1 text-body text-accent hover:underline">
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        Back to products
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title font-semibold text-primary">Addon groups</h1>
        {canManage ? (
          <Button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
          >
            Add group
          </Button>
        ) : null}
      </div>

      {showForm && canManage ? (
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-heading font-medium text-primary">{editingId ? "Edit group" : "New group"}</h2>
          {formError ? <p className="mt-2 text-body text-danger">{formError}</p> : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Input label="Group name" value={name} onChange={(e) => setName(e.target.value)} />
            <div>
              <span className="text-label uppercase tracking-wide text-muted">Selection type</span>
              <div className="mt-2 inline-flex rounded-lg border border-border p-0.5">
                <button
                  type="button"
                  className={`rounded-md px-3 py-1.5 text-body ${selectionType === "single" ? "bg-accent text-white" : "text-muted"}`}
                  onClick={() => setSelectionType("single")}
                >
                  Single
                </button>
                <button
                  type="button"
                  className={`rounded-md px-3 py-1.5 text-body ${selectionType === "multiple" ? "bg-accent text-white" : "text-muted"}`}
                  onClick={() => setSelectionType("multiple")}
                >
                  Multiple
                </button>
              </div>
            </div>
            <Input label="Min selections" type="number" min={0} value={minSel} onChange={(e) => setMinSel(e.target.value)} />
            <Input label="Max selections" type="number" min={0} value={maxSel} onChange={(e) => setMaxSel(e.target.value)} />
            <label className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 sm:col-span-2">
              <span className="text-body text-primary">Required</span>
              <input type="checkbox" className="h-4 w-4 accent-accent" checked={isRequired} onChange={(e) => setIsRequired(e.target.checked)} />
            </label>
          </div>
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <span className="text-label font-semibold uppercase tracking-wide text-muted">Addon items</span>
              <Button type="button" size="sm" variant="secondary" onClick={() => setItems((r) => [...r, { clientKey: newKey(), name: "", price: "0" }])}>
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                Row
              </Button>
            </div>
            <div className="mt-2 space-y-2">
              {items.map((row) => (
                <div key={row.clientKey} className="flex flex-wrap items-end gap-2">
                  <Input label="Name" value={row.name} onChange={(e) => setItems((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, name: e.target.value } : r)))} className="min-w-[10rem] flex-1" />
                  <Input label="Price" type="number" min={0} step="0.01" value={row.price} onChange={(e) => setItems((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, price: e.target.value } : r)))} className="w-28" />
                  <Button type="button" variant="ghost" size="sm" aria-label="Remove row" onClick={() => setItems((rs) => rs.filter((r) => r.clientKey !== row.clientKey))}>
                    <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.75} />
                  </Button>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <Button type="button" loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              Save
            </Button>
            <Button type="button" variant="secondary" onClick={() => { setShowForm(false); resetForm(); }}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        {groups.map((g) => {
          const open = openId === g.id;
          return (
            <div key={g.id} className="rounded-xl border border-border bg-card">
              <button
                type="button"
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface/50"
                onClick={() => setOpenId(open ? null : g.id)}
              >
                {open ? <ChevronDown className="h-4 w-4 shrink-0 text-muted" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-primary">{g.name}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Badge variant="neutral">{g.selectionType}</Badge>
                    {g.isRequired ? <Badge variant="warning">Required</Badge> : null}
                    <span className="text-label text-muted">{g.items.length} items</span>
                  </div>
                </div>
                {canManage ? (
                  <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
                    <Button type="button" size="sm" variant="secondary" onClick={() => loadEdit(g)}>
                      Edit
                    </Button>
                    <Button type="button" size="sm" variant="destructive" loading={deleteMutation.isPending} onClick={() => deleteMutation.mutate(g.id)}>
                      Delete
                    </Button>
                  </div>
                ) : null}
              </button>
              {open ? (
                <ul className="border-t border-border px-4 py-2">
                  {g.items.map((it) => (
                    <li key={it.id} className="flex justify-between py-1.5 text-body text-primary">
                      <span>{it.name}</span>
                      <span className="text-muted">₹{it.price.toFixed(2)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
        {groups.length === 0 ? <p className="text-body text-muted">No addon groups yet.</p> : null}
      </div>
    </div>
  );
}
