import type { DragEndEvent } from "@dnd-kit/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { FloorPlanEditorCanvas, FLOOR_GRID_UNIT_PX } from "../../components/tables/FloorPlanEditorCanvas";
import { TableFormSlideOver } from "../../components/tables/TableFormSlideOver";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Table, TableCell, TableRow as GridRow } from "../../components/ui/Table";
import { TABLE_STATUS_STYLES } from "../../constants/tableStatus";
import { useTablesRealtime } from "../../hooks/useTablesRealtime";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import type { TableRow } from "../../types/tables";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

function collectTableNamesFromCache(queryClient: ReturnType<typeof useQueryClient>, outletId: string): string[] {
  const cached = queryClient.getQueryData<TableRow[]>(queryKeys.tables(outletId));
  return (cached ?? []).map((t) => t.tableName);
}

const LIST_COLS = "minmax(120px,1.2fr) minmax(90px,0.9fr) 72px 100px 120px 100px 140px";

export function TablesSettingsPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageOutlets");

  const [tab, setTab] = useState<"list" | "editor">("list");
  const tabRef = useRef(tab);
  tabRef.current = tab;

  const [draftPositions, setDraftPositions] = useState<Record<string, { posX: number; posY: number }>>({});
  const draftRef = useRef(draftPositions);
  draftRef.current = draftPositions;

  const [externalBanner, setExternalBanner] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TableRow | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TableRow | null>(null);

  const tablesQuery = useQuery({
    queryKey: outletId ? queryKeys.tables(outletId) : ["tables", "none"],
    queryFn: async () => {
      const res = await api.get<TableRow[]>("/tables");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const sectionsQuery = useQuery({
    queryKey: outletId ? [...queryKeys.tables(outletId), "sections"] : ["tables", "sections", "none"],
    queryFn: async () => {
      const res = await api.get<string[]>("/tables/sections");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const sectionSuggestions = useMemo(() => {
    const fromApi = sectionsQuery.data ?? [];
    const fromTables = [...new Set((tablesQuery.data ?? []).map((t) => t.section).filter(Boolean))] as string[];
    return [...new Set([...fromApi, ...fromTables])].sort();
  }, [sectionsQuery.data, tablesQuery.data]);

  const hasUnsavedLayout = useMemo(() => {
    const data = tablesQuery.data;
    if (!data?.length) return false;
    return data.some((t) => {
      const d = draftPositions[t.id];
      if (!d) return false;
      return Math.abs(d.posX - t.posX) > 0.001 || Math.abs(d.posY - t.posY) > 0.001;
    });
  }, [tablesQuery.data, draftPositions]);

  useTablesRealtime(outletId ?? undefined, {
    onExternalFloorPlan: () => {
      if (tabRef.current !== "editor") return;
      const data = queryClient.getQueryData<TableRow[]>(queryKeys.tables(outletId!));
      if (!data?.length) return;
      const draft = draftRef.current;
      const conflict = data.some((t) => {
        const d = draft[t.id];
        return d && (Math.abs(d.posX - t.posX) > 0.001 || Math.abs(d.posY - t.posY) > 0.001);
      });
      if (conflict) setExternalBanner(true);
    },
  });

  useEffect(() => {
    const data = tablesQuery.data;
    if (!data?.length) return;
    if (!hasUnsavedLayout) {
      setDraftPositions(Object.fromEntries(data.map((t) => [t.id, { posX: t.posX, posY: t.posY }])));
    }
  }, [tablesQuery.data, hasUnsavedLayout]);

  const repositionMut = useMutation({
    mutationFn: async (positions: Array<{ id: string; posX: number; posY: number }>) => {
      await api.post("/tables/reposition", { positions });
    },
    onSuccess: () => {
      setExternalBanner(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId!) });
    },
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/tables/${id}`);
    },
    onSuccess: () => {
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId!) });
    },
  });

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, delta } = e;
    const id = String(active.id);
    setDraftPositions((prev) => {
      const base = prev[id] ?? { posX: 0, posY: 0 };
      const g = FLOOR_GRID_UNIT_PX;
      return {
        ...prev,
        [id]: {
          posX: Math.round((base.posX + delta.x / g) * 100) / 100,
          posY: Math.round((base.posY + delta.y / g) * 100) / 100,
        },
      };
    });
  };

  const discardLayout = () => {
    const data = tablesQuery.data ?? [];
    setDraftPositions(Object.fromEntries(data.map((t) => [t.id, { posX: t.posX, posY: t.posY }])));
    setExternalBanner(false);
  };

  const reloadLayoutFromServer = () => {
    const data = queryClient.getQueryData<TableRow[]>(queryKeys.tables(outletId!));
    if (data?.length) {
      setDraftPositions(Object.fromEntries(data.map((t) => [t.id, { posX: t.posX, posY: t.posY }])));
    }
    setExternalBanner(false);
  };

  const saveLayout = () => {
    const data = tablesQuery.data ?? [];
    const positions = data.map((t) => {
      const d = draftPositions[t.id] ?? { posX: t.posX, posY: t.posY };
      return { id: t.id, posX: d.posX, posY: d.posY };
    });
    repositionMut.mutate(positions);
  };

  if (!outletId) {
    return <p className="text-body text-muted">Outlet required.</p>;
  }

  const tables = tablesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-title font-semibold text-primary">Tables</h1>
        <p className="mt-1 text-body text-muted">Configure dining tables and the floor plan layout.</p>
      </div>

      <div className="inline-flex rounded-lg border border-border p-0.5">
        <button
          type="button"
          onClick={() => setTab("list")}
          className={cn(
            "rounded-md px-4 py-2 text-body font-medium",
            tab === "list" ? "bg-accent text-white" : "text-muted hover:text-primary",
          )}
        >
          List view
        </button>
        <button
          type="button"
          onClick={() => setTab("editor")}
          className={cn(
            "rounded-md px-4 py-2 text-body font-medium",
            tab === "editor" ? "bg-accent text-white" : "text-muted hover:text-primary",
          )}
        >
          Floor plan editor
        </button>
      </div>

      {tab === "editor" && externalBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-body text-amber-950">
          <span>The layout was updated on another device.</span>
          <Button type="button" size="sm" variant="secondary" onClick={reloadLayoutFromServer}>
            Reload layout
          </Button>
        </div>
      ) : null}

      {tab === "list" ? (
        <>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Add table
              </Button>
              <Button type="button" variant="secondary" onClick={() => setBulkOpen(true)}>
                Bulk add
              </Button>
            </div>
          ) : null}

          {tablesQuery.isLoading ? (
            <p className="text-body text-muted">Loading…</p>
          ) : tables.length === 0 ? (
            <p className="text-body text-muted">No tables yet.</p>
          ) : (
            <Table columnTemplate={LIST_COLS}>
              <GridRow header>
                <TableCell>Table</TableCell>
                <TableCell>Section</TableCell>
                <TableCell>Capacity</TableCell>
                <TableCell>Shape</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Position</TableCell>
                <TableCell>Actions</TableCell>
              </GridRow>
              {tables.map((t: TableRow) => {
                const st = TABLE_STATUS_STYLES[t.status];
                return (
                  <GridRow key={t.id}>
                    <TableCell className="font-medium">{t.tableName}</TableCell>
                    <TableCell className="text-muted">{t.section ?? "—"}</TableCell>
                    <TableCell>{t.capacity}</TableCell>
                    <TableCell className="capitalize">{t.shape}</TableCell>
                    <TableCell>
                      <span className={cn("inline-flex rounded-md px-2 py-0.5 text-label font-medium", st.badge)}>{st.label}</span>
                    </TableCell>
                    <TableCell className="font-mono text-label text-muted">
                      {t.posX}, {t.posY}
                    </TableCell>
                    <TableCell>
                      {canManage ? (
                        <div className="flex flex-wrap gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditing(t);
                              setFormOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                          <Button type="button" size="sm" variant="destructive" onClick={() => setDeleteTarget(t)}>
                            Delete
                          </Button>
                        </div>
                      ) : (
                        <span className="text-label text-muted">—</span>
                      )}
                    </TableCell>
                  </GridRow>
                );
              })}
            </Table>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={saveLayout} disabled={!hasUnsavedLayout} loading={repositionMut.isPending}>
              Save layout
            </Button>
            <Button type="button" variant="secondary" onClick={discardLayout} disabled={!hasUnsavedLayout}>
              Discard
            </Button>
            {repositionMut.isError ? (
              <span className="text-body text-danger">{getApiErrorMessage(repositionMut.error)}</span>
            ) : null}
          </div>
          {tables.length === 0 ? (
            <p className="text-body text-muted">Add tables in List view first.</p>
          ) : (
            <FloorPlanEditorCanvas tables={tables} draftPositions={draftPositions} onDragEnd={handleDragEnd} />
          )}
        </div>
      )}

      {canManage ? (
        <TableFormSlideOver
          isOpen={formOpen}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          outletId={outletId}
          editing={editing}
          sectionSuggestions={sectionSuggestions}
        />
      ) : null}

      {bulkOpen && canManage ? (
        <BulkAddModal
          outletId={outletId}
          existingTableNames={tables.map((t) => t.tableName)}
          onClose={() => setBulkOpen(false)}
          onDone={() => setBulkOpen(false)}
        />
      ) : null}

      {deleteTarget ? (
        <Modal
          open
          title="Delete table?"
          dismissible
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" loading={deleteMut.isPending} onClick={() => deleteMut.mutate(deleteTarget.id)}>
                Delete
              </Button>
            </>
          }
        >
          <p className="text-body text-muted">Remove {deleteTarget.tableName}? This cannot be undone.</p>
        </Modal>
      ) : null}
    </div>
  );
}

/** Pick `Table 1`, `Table 2`, … names that are not already used in the outlet (or in this batch). */
function allocateSequentialTableNames(count: number, existingNames: string[]): string[] {
  const used = new Set(existingNames.map((n) => n.trim()).filter(Boolean));
  const out: string[] = [];
  let k = 1;
  while (out.length < count) {
    const candidate = `Table ${k}`;
    if (!used.has(candidate)) {
      out.push(candidate);
      used.add(candidate);
    }
    k += 1;
    if (k > 500_000) {
      throw new Error("Could not find enough free table names.");
    }
  }
  return out;
}

function BulkAddModal({
  outletId,
  existingTableNames,
  onClose,
  onDone,
}: {
  outletId: string;
  existingTableNames: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [count, setCount] = useState("5");
  const [section, setSection] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: async () => {
      const n = Number.parseInt(count, 10);
      if (Number.isNaN(n) || n < 1 || n > 200) throw new Error("Enter a number between 1 and 200.");
      const sec = section.trim() || null;
      const fromCache = collectTableNamesFromCache(queryClient, outletId);
      const mergedNames = [...new Set([...existingTableNames, ...fromCache].map((x) => x.trim()).filter(Boolean))];
      const names = allocateSequentialTableNames(n, mergedNames);
      const tables = names.map((tableName, i) => ({
        tableName,
        section: sec,
        capacity: 4,
        posX: (i % 8) * 2,
        posY: Math.floor(i / 8) * 2,
        shape: "rectangle" as const,
        sortOrder: i,
      }));
      await api.post("/tables/bulk-create", { tables });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      onDone();
    },
    onError: (e) => setError(getApiErrorMessage(e)),
  });

  return (
    <Modal
      open
      title="Bulk add tables"
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mut.isPending}>
            Cancel
          </Button>
          <Button type="button" loading={mut.isPending} onClick={() => mut.mutate()}>
            Create
          </Button>
        </>
      }
    >
      {error ? <p className="text-body text-danger">{error}</p> : null}
      <div className="mt-2 space-y-3">
        <Input label="How many tables?" type="number" min={1} max={200} value={count} onChange={(e) => setCount(e.target.value)} />
        <Input label="Section (optional)" value={section} onChange={(e) => setSection(e.target.value)} placeholder="e.g. Indoor" />
        <p className="text-label text-muted">
          Names use the next free <span className="font-mono">Table N</span> sequence (skips numbers already in use).
          Adjust names in the list after creation.
        </p>
      </div>
    </Modal>
  );
}
