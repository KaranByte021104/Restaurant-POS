import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Select } from "../../components/ui/Select";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import type { CategoryTreeNode } from "../../lib/menuTree";
import { queryKeys } from "../../lib/queryKeys";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useMenuRealtime } from "../../hooks/useMenuRealtime";

function flattenParents(nodes: CategoryTreeNode[], depth = 0, skipId?: string): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  for (const n of nodes) {
    if (n.id === skipId) continue;
    out.push({ id: n.id, label: `${"— ".repeat(depth)}${n.name}` });
    out.push(...flattenParents(n.children, depth + 1, skipId));
  }
  return out;
}

export function CategoriesPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageMenu");

  useMenuRealtime(outletId);

  const [selectedRootId, setSelectedRootId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    name: "",
    colorHex: "#64748b",
    kitchenStation: "",
    slaMins: "",
    parentId: "" as string | "",
  });
  const [editing, setEditing] = useState<CategoryTreeNode | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CategoryTreeNode | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
    queryFn: async () => {
      const res = await api.get<CategoryTreeNode[]>("/menu/categories");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const roots = q.data ?? [];

  const selectedRoot = useMemo(() => {
    if (!selectedRootId) return roots[0] ?? null;
    return roots.find((r) => r.id === selectedRootId) ?? roots[0] ?? null;
  }, [roots, selectedRootId]);

  const rightList = selectedRoot?.children ?? [];

  const createMutation = useMutation({
    mutationFn: async () => {
      await api.post("/menu/categories", {
        name: form.name.trim(),
        colorHex: form.colorHex || null,
        kitchenStation: form.kitchenStation.trim() || null,
        slaMins: form.slaMins ? Number(form.slaMins) : null,
        parentCategoryId: form.parentId || null,
        sortOrder: 0,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["menu"] });
      setShowAdd(false);
      setForm({ name: "", colorHex: "#64748b", kitchenStation: "", slaMins: "", parentId: "" });
      setFormError(null);
    },
    onError: (e) => setFormError(getApiErrorMessage(e)),
  });

  const patchMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      await api.patch(`/menu/categories/${editing.id}`, {
        name: form.name.trim(),
        colorHex: form.colorHex || null,
        kitchenStation: form.kitchenStation.trim() || null,
        slaMins: form.slaMins ? Number(form.slaMins) : null,
        parentCategoryId: form.parentId || null,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["menu"] });
      setEditing(null);
      setFormError(null);
    },
    onError: (e) => setFormError(getApiErrorMessage(e)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/menu/categories/${id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["menu"] });
      setDeleteTarget(null);
    },
    onError: (e) => setFormError(getApiErrorMessage(e)),
  });

  const reorderMutation = useMutation({
    mutationFn: async (orders: { id: string; sortOrder: number }[]) => {
      const first = orders[0]?.id;
      if (!first) return;
      await api.post(`/menu/categories/${first}/reorder`, { orders });
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["menu"] }),
  });

  const openEdit = (c: CategoryTreeNode) => {
    setEditing(c);
    setForm({
      name: c.name,
      colorHex: c.colorHex ?? "#64748b",
      kitchenStation: c.kitchenStation ?? "",
      slaMins: c.slaMins != null ? String(c.slaMins) : "",
      parentId: c.parentId ?? "",
    });
    setShowAdd(false);
    setFormError(null);
  };

  const reorderSiblings = (list: CategoryTreeNode[], from: number, to: number) => {
    const next = [...list];
    const [m] = next.splice(from, 1);
    if (!m) return;
    next.splice(to, 0, m);
    const orders = next.map((c, i) => ({ id: c.id, sortOrder: i }));
    reorderMutation.mutate(orders);
  };

  if (!outletId) {
    return <p className="text-body text-muted">Outlet required.</p>;
  }

  const parentOptionsForAdd = flattenParents(roots, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to="/app/products"
          className="inline-flex items-center gap-1 text-body text-accent hover:underline"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          Back to products
        </Link>
      </div>
      <h1 className="text-title font-semibold text-primary">Categories</h1>

      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => { setShowAdd((s) => !s); setEditing(null); setFormError(null); }}>
            {showAdd ? "Cancel add" : "Add category"}
          </Button>
        </div>
      ) : null}

      {showAdd && canManage ? (
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-heading font-medium text-primary">New category</h2>
          {formError ? <p className="mt-2 text-body text-danger">{formError}</p> : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Input label="Name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <div className="flex flex-col gap-1">
              <span className="text-label uppercase tracking-wide text-muted">Colour</span>
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 shrink-0 rounded-full border border-border" style={{ backgroundColor: form.colorHex }} />
                <Input value={form.colorHex} onChange={(e) => setForm((f) => ({ ...f, colorHex: e.target.value }))} placeholder="#RRGGBB" />
              </div>
            </div>
            <Input label="Kitchen station" value={form.kitchenStation} onChange={(e) => setForm((f) => ({ ...f, kitchenStation: e.target.value }))} />
            <Input label="SLA minutes" type="number" min={0} value={form.slaMins} onChange={(e) => setForm((f) => ({ ...f, slaMins: e.target.value }))} />
            <Select
              label="Parent category"
              value={form.parentId}
              onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}
              className="sm:col-span-2"
            >
              <option value="">Top level (or under selected column)</option>
              {parentOptionsForAdd.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
          <Button type="button" className="mt-4" loading={createMutation.isPending} onClick={() => createMutation.mutate()}>
            Save category
          </Button>
        </div>
      ) : null}

      {editing && canManage ? (
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-heading font-medium text-primary">Edit {editing.name}</h2>
          {formError ? <p className="mt-2 text-body text-danger">{formError}</p> : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Input label="Name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <div className="flex flex-col gap-1">
              <span className="text-label uppercase tracking-wide text-muted">Colour</span>
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 shrink-0 rounded-full border border-border" style={{ backgroundColor: form.colorHex }} />
                <Input value={form.colorHex} onChange={(e) => setForm((f) => ({ ...f, colorHex: e.target.value }))} />
              </div>
            </div>
            <Input label="Kitchen station" value={form.kitchenStation} onChange={(e) => setForm((f) => ({ ...f, kitchenStation: e.target.value }))} />
            <Input label="SLA minutes" type="number" min={0} value={form.slaMins} onChange={(e) => setForm((f) => ({ ...f, slaMins: e.target.value }))} />
            <Select
              label="Parent"
              value={form.parentId}
              onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value }))}
              className="sm:col-span-2"
            >
              <option value="">Top level</option>
              {flattenParents(roots, 0, editing.id).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="mt-4 flex gap-2">
            <Button type="button" loading={patchMutation.isPending} onClick={() => patchMutation.mutate()}>
              Save
            </Button>
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-label font-semibold uppercase tracking-wide text-muted">
            Top-level categories
          </div>
          <ul className="divide-y divide-border">
            {roots.map((c, idx) => (
              <li
                key={c.id}
                draggable={canManage}
                onDragStart={() => setDragId(c.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!canManage || !dragId || dragId === c.id) return;
                  const from = roots.findIndex((x) => x.id === dragId);
                  if (from < 0) return;
                  reorderSiblings(roots, from, idx);
                  setDragId(null);
                }}
                className={`flex cursor-pointer items-center gap-3 px-4 py-3 ${selectedRoot?.id === c.id ? "bg-accent/10" : "hover:bg-surface/60"}`}
                onClick={() => setSelectedRootId(c.id)}
              >
                <span className="h-3 w-3 shrink-0 rounded-full border border-border" style={{ backgroundColor: c.colorHex ?? "#ccc" }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-primary">{c.name}</p>
                  <p className="text-label text-muted">
                    {c.activeItemCount} items · sort {c.sortOrder}
                  </p>
                </div>
                {canManage ? (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" className="rounded p-1 text-muted hover:bg-surface hover:text-primary" onClick={(e) => { e.stopPropagation(); openEdit(c); }}>
                      <Pencil className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                    <button type="button" className="rounded p-1 text-muted hover:bg-surface hover:text-danger" onClick={(e) => { e.stopPropagation(); setDeleteTarget(c); }}>
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-label font-semibold uppercase tracking-wide text-muted">
            Subcategories {selectedRoot ? `of ${selectedRoot.name}` : ""}
          </div>
          <ul className="divide-y divide-border">
            {rightList.length === 0 ? (
              <li className="px-4 py-8 text-center text-body text-muted">No subcategories. Select a parent on the left.</li>
            ) : (
              rightList.map((c, idx) => (
                <li
                  key={c.id}
                  draggable={canManage}
                  onDragStart={() => setDragId(c.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (!canManage || !dragId || dragId === c.id) return;
                    const from = rightList.findIndex((x) => x.id === dragId);
                    if (from < 0) return;
                    reorderSiblings(rightList, from, idx);
                    setDragId(null);
                  }}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-surface/60"
                >
                  <span className="h-3 w-3 shrink-0 rounded-full border border-border" style={{ backgroundColor: c.colorHex ?? "#ccc" }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-primary">{c.name}</p>
                    <p className="text-label text-muted">
                      {c.activeItemCount} items · sort {c.sortOrder}
                    </p>
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 gap-1">
                      <button type="button" className="rounded p-1 text-muted hover:bg-surface hover:text-primary" onClick={() => openEdit(c)}>
                        <Pencil className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                      <button type="button" className="rounded p-1 text-muted hover:bg-surface hover:text-danger" onClick={() => setDeleteTarget(c)}>
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    </div>
                  ) : null}
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      {deleteTarget ? (
        <Modal
          open
          dismissible
          title="Delete category?"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" loading={deleteMutation.isPending} onClick={() => deleteMutation.mutate(deleteTarget.id)}>
                Delete
              </Button>
            </>
          }
        >
          <p className="text-body text-muted">
            {deleteTarget.activeItemCount > 0
              ? `This category tree has ${deleteTarget.activeItemCount} active item(s). Deletion may be blocked until items are moved.`
              : "This category will be hidden from the menu."}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
