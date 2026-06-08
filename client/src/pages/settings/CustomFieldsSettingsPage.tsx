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
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type FieldType = "text" | "number" | "boolean" | "select";

type CustomFieldRow = {
  id: string;
  fieldName: string;
  fieldType: FieldType;
  options: unknown;
  isRequired: boolean;
  appliesTo: "all" | "dine_in" | "takeaway" | "delivery";
  isActive: boolean;
};

const COLS = "minmax(0,1.4fr) 100px 88px 120px 88px 100px";

function appliesLabel(a: CustomFieldRow["appliesTo"]) {
  if (a === "all") return "All";
  if (a === "dine_in") return "Dine-In";
  if (a === "takeaway") return "Takeaway";
  return "Delivery";
}

function typeLabel(t: FieldType) {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function CustomFieldsSettingsPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageMenu");

  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState<CustomFieldRow | null>(null);
  const [fieldName, setFieldName] = useState("");
  const [fieldType, setFieldType] = useState<FieldType>("text");
  const [optionRows, setOptionRows] = useState<string[]>(["", ""]);
  const [isRequired, setIsRequired] = useState(false);
  const [appliesTo, setAppliesTo] = useState<CustomFieldRow["appliesTo"]>("all");

  const listQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.customFields(outletId) : ["customFields", "none"],
    queryFn: async () => {
      const res = await api.get<CustomFieldRow[]>("/settings/custom-fields");
      return res.data;
    },
    enabled: Boolean(outletId && canManage),
  });

  const invalidate = async () => {
    if (outletId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.customFields(outletId) });
    }
  };

  const createMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await api.post<CustomFieldRow>("/settings/custom-fields", body);
      return res.data;
    },
    onSuccess: async () => {
      await invalidate();
      emitToast("Custom field saved.", "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const patchMutation = useMutation({
    mutationFn: async (p: { id: string; body: Record<string, unknown> }) => {
      const res = await api.patch<CustomFieldRow>(`/settings/custom-fields/${p.id}`, p.body);
      return res.data;
    },
    onSuccess: async () => {
      await invalidate();
      emitToast("Custom field updated.", "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const toggleMutation = useMutation({
    mutationFn: async (p: { id: string; isActive: boolean }) => {
      await api.patch(`/settings/custom-fields/${p.id}`, { isActive: p.isActive });
    },
    onMutate: async ({ id, isActive }) => {
      if (!outletId) return;
      await queryClient.cancelQueries({ queryKey: queryKeys.settings.customFields(outletId) });
      const prev = queryClient.getQueryData<CustomFieldRow[]>(queryKeys.settings.customFields(outletId));
      queryClient.setQueryData<CustomFieldRow[]>(queryKeys.settings.customFields(outletId), (old) =>
        (old ?? []).map((r) => (r.id === id ? { ...r, isActive } : r)),
      );
      return { prev };
    },
    onError: (e, _p, ctx) => {
      if (outletId && ctx?.prev) {
        queryClient.setQueryData(queryKeys.settings.customFields(outletId), ctx.prev);
      }
      emitToast(getApiErrorMessage(e));
    },
    onSettled: () => void invalidate(),
  });

  const closePanel = () => {
    setPanelOpen(false);
    setEditing(null);
    setFieldName("");
    setFieldType("text");
    setOptionRows(["", ""]);
    setIsRequired(false);
    setAppliesTo("all");
  };

  const openCreate = () => {
    setEditing(null);
    setFieldName("");
    setFieldType("text");
    setOptionRows(["", ""]);
    setIsRequired(false);
    setAppliesTo("all");
    setPanelOpen(true);
  };

  const openEdit = (row: CustomFieldRow) => {
    setEditing(row);
    setFieldName(row.fieldName);
    setFieldType(row.fieldType);
    setIsRequired(row.isRequired);
    setAppliesTo(row.appliesTo);
    if (row.fieldType === "select" && Array.isArray(row.options) && row.options.length >= 2) {
      setOptionRows(row.options.map((x) => String(x)));
    } else {
      setOptionRows(["", ""]);
    }
    setPanelOpen(true);
  };

  const submit = () => {
    if (!fieldName.trim()) {
      emitToast("Enter a field name.", "info");
      return;
    }
    let options: string[] | undefined;
    if (fieldType === "select") {
      options = optionRows.map((s) => s.trim()).filter(Boolean);
      if (options.length < 2) {
        emitToast("Select fields need at least two options.", "info");
        return;
      }
    }
    const body: Record<string, unknown> = {
      fieldName: fieldName.trim(),
      fieldType,
      isRequired,
      appliesTo,
    };
    if (fieldType === "select") body.options = options;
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
    return <p className="text-body text-muted">You don&apos;t have permission.</p>;
  }

  const rows = listQuery.data ?? [];
  const busy = createMutation.isPending || patchMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Custom fields</h1>
          <p className="mt-1 text-body text-muted">Extra order details captured at the POS.</p>
        </div>
        <Button type="button" onClick={openCreate}>
          Add custom field
        </Button>
      </div>

      {listQuery.isLoading ? (
        <p className="text-muted">Loading…</p>
      ) : listQuery.isError ? (
        <p className="text-danger">Could not load fields.</p>
      ) : (
        <Table columnTemplate={COLS} className="text-body">
          <TableRow header>
            <TableCell>Field name</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Required</TableCell>
            <TableCell>Applies to</TableCell>
            <TableCell>Active</TableCell>
            <TableCell className="text-right">Actions</TableCell>
          </TableRow>
          {rows.map((f) => (
            <TableRow key={f.id}>
              <TableCell className="font-medium text-primary">{f.fieldName}</TableCell>
              <TableCell>
                <Badge variant="neutral">{typeLabel(f.fieldType)}</Badge>
              </TableCell>
              <TableCell>{f.isRequired ? <Badge variant="warning">Required</Badge> : <span className="text-muted">—</span>}</TableCell>
              <TableCell>
                <Badge variant="neutral">{appliesLabel(f.appliesTo)}</Badge>
              </TableCell>
              <TableCell>
                <Toggle
                  checked={f.isActive}
                  disabled={toggleMutation.isPending}
                  aria-label={`${f.fieldName} active`}
                  onChange={(on) => toggleMutation.mutate({ id: f.id, isActive: on })}
                />
              </TableCell>
              <TableCell className="text-right">
                <Button type="button" size="sm" variant="secondary" onClick={() => openEdit(f)}>
                  Edit
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </Table>
      )}

      <SlideOver isOpen={panelOpen} onClose={closePanel} title={editing ? "Edit field" : "Add custom field"}>
        <div className="space-y-4">
          <Input label="Field name" value={fieldName} onChange={(e) => setFieldName(e.target.value)} />

          <div>
            <span className="mb-2 block text-label text-muted">Field type</span>
            <div className="flex flex-wrap gap-2">
              {(["text", "number", "boolean", "select"] as const).map((t) => (
                <Button
                  key={t}
                  type="button"
                  size="sm"
                  variant={fieldType === t ? "primary" : "secondary"}
                  onClick={() => setFieldType(t)}
                >
                  {typeLabel(t)}
                </Button>
              ))}
            </div>
          </div>

          {fieldType === "select" ? (
            <div className="space-y-2">
              <span className="text-label text-muted">Options (min 2)</span>
              {optionRows.map((row, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    value={row}
                    onChange={(e) =>
                      setOptionRows((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    placeholder={`Option ${i + 1}`}
                  />
                  {optionRows.length > 2 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setOptionRows((prev) => prev.filter((_, j) => j !== i))}
                    >
                      Remove
                    </Button>
                  ) : null}
                </div>
              ))}
              <Button type="button" size="sm" variant="secondary" onClick={() => setOptionRows((p) => [...p, ""])}>
                Add option
              </Button>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
            <p className="text-body font-medium text-primary">Required</p>
            <Toggle checked={isRequired} onChange={setIsRequired} aria-label="Required field" />
          </div>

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
