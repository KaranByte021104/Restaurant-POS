import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PERMISSION_DEFINITIONS,
  PERMISSION_GROUP_LABELS,
  PERMISSION_GROUP_ORDER,
  PERMISSION_KEY_GROUPS,
  PERMISSION_KEYS,
  type PermissionGroupId,
  type PermissionKey,
} from "@pos/shared";
import { Button } from "../../components/ui/Button";
import { Toggle } from "../../components/ui/Toggle";
import type { PermissionMatrix, PermissionsSettingsResponse } from "../../hooks/usePermission";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
const ROLE_COLUMNS = ["owner", "manager", "cashier", "waiter", "kitchen_staff"] as const;
const EDIT_ROLES = ["manager", "cashier", "waiter", "kitchen_staff"] as const;

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  manager: "Manager",
  cashier: "Cashier",
  waiter: "Waiter",
  kitchen_staff: "Kitchen Staff",
};

function cloneMatrix(m: PermissionMatrix): PermissionMatrix {
  return JSON.parse(JSON.stringify(m)) as PermissionMatrix;
}

function countChanges(original: PermissionMatrix | null, local: PermissionMatrix | null): number {
  if (!original || !local) return 0;
  let n = 0;
  for (const role of EDIT_ROLES) {
    for (const key of PERMISSION_KEYS) {
      if (original[role]?.[key] !== local[role]?.[key]) n += 1;
    }
  }
  return n;
}

function buildPatch(original: PermissionMatrix, local: PermissionMatrix): Record<string, Record<string, boolean>> {
  const patch: Record<string, Record<string, boolean>> = {};
  for (const role of EDIT_ROLES) {
    for (const key of PERMISSION_KEYS) {
      const before = original[role]?.[key] === true;
      const after = local[role]?.[key] === true;
      if (before !== after) {
        if (!patch[role]) patch[role] = {};
        patch[role]![key] = after;
      }
    }
  }
  return patch;
}

function sortedDefinitionKeys(): PermissionKey[] {
  const buckets = new Map<PermissionGroupId, PermissionKey[]>();
  for (const g of PERMISSION_GROUP_ORDER) buckets.set(g, []);
  for (const def of PERMISSION_DEFINITIONS) {
    const g = PERMISSION_KEY_GROUPS[def.key];
    buckets.get(g)!.push(def.key);
  }
  return PERMISSION_GROUP_ORDER.flatMap((g) => buckets.get(g)!);
}

function defByKey(): Map<PermissionKey, (typeof PERMISSION_DEFINITIONS)[number]> {
  const m = new Map<PermissionKey, (typeof PERMISSION_DEFINITIONS)[number]>();
  for (const d of PERMISSION_DEFINITIONS) m.set(d.key, d);
  return m;
}

export function PermissionsSettingsPage() {
  const canManage = usePermission("can_manage_settings");
  const queryClient = useQueryClient();
  const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
  const isOwner = useAuthStore((s) => s.user?.role === "owner");

  const originalRef = useRef<PermissionMatrix | null>(null);
  const [localMatrix, setLocalMatrix] = useState<PermissionMatrix | null>(null);

  const permissionsQuery = useQuery({
    queryKey: queryKeys.settings.permissions.detail(merchantId),
    queryFn: async () => {
      const res = await api.get<PermissionsSettingsResponse>("/settings/permissions");
      return res.data;
    },
    enabled: Boolean(merchantId && canManage && isOwner),
  });

  useEffect(() => {
    if (permissionsQuery.data?.matrix) {
      const c = cloneMatrix(permissionsQuery.data.matrix);
      originalRef.current = c;
      setLocalMatrix(cloneMatrix(permissionsQuery.data.matrix));
    }
  }, [permissionsQuery.data?.matrix]);

  const changeCount = useMemo(() => countChanges(originalRef.current, localMatrix), [localMatrix]);

  const sections = useMemo(() => {
    const keys = sortedDefinitionKeys();
    const out: { group: PermissionGroupId; keys: PermissionKey[] }[] = [];
    for (const key of keys) {
      const g = PERMISSION_KEY_GROUPS[key];
      const last = out[out.length - 1];
      if (!last || last.group !== g) out.push({ group: g, keys: [key] });
      else last.keys.push(key);
    }
    return out;
  }, []);

  const setCell = useCallback((role: string, key: PermissionKey, value: boolean) => {
    if (role === "owner") return;
    setLocalMatrix((prev) => {
      if (!prev) return prev;
      const next = cloneMatrix(prev);
      if (!next[role]) next[role] = {};
      next[role]![key] = value;
      return next;
    });
  }, []);

  const saveMutation = useMutation({
    mutationFn: async (patch: Record<string, Record<string, boolean>>) => {
      const res = await api.patch<PermissionsSettingsResponse>("/settings/permissions", patch);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });
      emitToast("Permissions saved.", "info");
      const c = cloneMatrix(data.matrix);
      originalRef.current = c;
      setLocalMatrix(c);
    },
  });

  const [saveError, setSaveError] = useState<string | null>(null);

  const onSave = () => {
    setSaveError(null);
    const orig = originalRef.current;
    if (!orig || !localMatrix) return;
    const patch = buildPatch(orig, localMatrix);
    if (Object.keys(patch).length === 0) return;
    saveMutation.mutate(patch, {
      onError: (e) => setSaveError(getApiErrorMessage(e)),
    });
  };

  if (!canManage || !isOwner) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <p className="text-body text-muted">You don&apos;t have access to change role permissions.</p>
        <p className="mt-2 text-label text-muted">Only the business owner can manage the permissions matrix.</p>
      </div>
    );
  }

  if (permissionsQuery.isLoading || !localMatrix) {
    return <p className="text-body text-muted">Loading permissions…</p>;
  }

  if (permissionsQuery.isError) {
    return <p className="text-body text-danger">{getApiErrorMessage(permissionsQuery.error)}</p>;
  }

  const defMap = defByKey();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-title font-semibold text-primary">Permissions</h1>
        <Button
          type="button"
          onClick={onSave}
          disabled={changeCount === 0}
          loading={saveMutation.isPending}
        >
          Save ({changeCount} {changeCount === 1 ? "change" : "changes"})
        </Button>
      </div>

      {saveError ? <p className="text-label text-danger">{saveError}</p> : null}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <div
          className="grid min-w-[720px] gap-0"
          style={{
            gridTemplateColumns: "200px repeat(5, minmax(0, 1fr))",
          }}
        >
          <div className="sticky left-0 z-20 border-b border-r border-border bg-card px-3 py-3 text-label font-medium text-muted" />
          {ROLE_COLUMNS.map((role) => (
            <div
              key={role}
              className="sticky top-0 z-10 border-b border-border bg-surface/95 px-2 py-3 text-center text-label font-semibold text-primary backdrop-blur-sm"
            >
              <span className="inline-flex items-center justify-center gap-1">
                {ROLE_LABELS[role] ?? role}
                {role === "owner" ? (
                  <span className="text-muted" title="Owner permissions cannot be modified.">
                    <Lock className="h-3.5 w-3.5" strokeWidth={2} />
                  </span>
                ) : null}
              </span>
            </div>
          ))}

          {sections.map(({ group, keys: gKeys }) => (
            <div key={group} className="contents">
              <div className="col-span-6 border-b border-border bg-muted/30 px-3 py-2 text-label font-medium text-muted">
                {PERMISSION_GROUP_LABELS[group]}
              </div>
              {gKeys.map((key) => {
                const def = defMap.get(key)!;
                return (
                  <div key={key} className="contents">
                    <div className="sticky left-0 z-[1] border-b border-r border-border bg-card px-3 py-2 text-body text-primary">
                      <span title={def.description}>{def.label}</span>
                    </div>
                    {ROLE_COLUMNS.map((role) => {
                      const ownerCol = role === "owner";
                      const checked = ownerCol ? true : localMatrix[role]?.[key] === true;
                      return (
                        <div
                          key={`${key}-${role}`}
                          className="flex items-center justify-center border-b border-border py-2"
                        >
                          <Toggle
                            checked={checked}
                            disabled={ownerCol}
                            onChange={(v) => setCell(role, key, v)}
                            aria-label={`${def.label} for ${ROLE_LABELS[role]}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
