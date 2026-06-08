import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShoppingBag, Truck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OccupiedTablePopover } from "../../components/tables/OccupiedTablePopover";
import { TableTileStatusRow } from "../../components/tables/TableTileStatusRow";
import { TransferTableModal } from "../../components/tables/TransferTableModal";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { TABLE_STATUS_STYLES, TABLE_TILE_TRANSITION } from "../../constants/tableStatus";
import { useTablesRealtime } from "../../hooks/useTablesRealtime";
import { useSocketEvent } from "../../hooks/useSocketEvent";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import {
  computeFloorCanvasSize,
  FLOOR_GRID_UNIT_PX,
  getFloorTileBox,
} from "../../lib/floorPlanGeometry";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
import { cn } from "../../lib/cn";
import type { TableRow } from "../../types/tables";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import type { ReservationRow } from "../../types/reservations";

export function FloorPlanPage() {
  const navigate = useNavigate();
  const outletId = useEffectiveOutletId();
  const [section, setSection] = useState<string | "all">("all");
  const [search, setSearch] = useState("");
  const [popover, setPopover] = useState<{ table: TableRow; anchor: HTMLElement } | null>(null);
  const [reservedPopover, setReservedPopover] = useState<{ table: TableRow; anchor: HTMLElement } | null>(null);
  const [transferSource, setTransferSource] = useState<TableRow | null>(null);
  const queryClient = useQueryClient();

  useTablesRealtime(outletId ?? undefined);

  // Real-time reservation updates so table tiles reflect cancel/complete/status changes instantly
  useSocketEvent<{ outlet_id?: string; reservation?: ReservationRow }>("RESERVATION_UPDATED", (payload) => {
    if (!outletId || payload?.outlet_id !== outletId || !payload.reservation) return;
    const updated = payload.reservation;
    const d = updated.reservationDate;
    queryClient.setQueryData<ReservationRow[] | undefined>(queryKeys.reservations.list(outletId, d), (old) => {
      const rows = old ?? [];
      const idx = rows.findIndex((r) => r.id === updated.id);
      if (idx < 0) return [...rows, updated];
      const next = [...rows];
      next[idx] = updated;
      return next;
    });
    // Also refresh today's reservations if date differs
    if (d !== today) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, today) });
    }
    // Sprint 23: Ensure table tiles reflect potential status changes
    void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
  });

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

  const sectionRows = useMemo(() => {
    return Array.isArray(sectionsQuery.data) ? sectionsQuery.data : [];
  }, [sectionsQuery.data]);

  const today = new Date().toISOString().slice(0, 10);
  const reservationsQuery = useQuery({
    queryKey: outletId ? queryKeys.reservations.list(outletId, today) : ["reservations", "today", "none"],
    queryFn: async () => {
      const res = await api.get<ReservationRow[]>("/reservations", { params: { date: today } });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const filtered = useMemo(() => {
    let rows = tablesQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (q) rows = rows.filter((t) => t.tableName.toLowerCase().includes(q));
    if (section !== "all") rows = rows.filter((t) => (t.section ?? "") === section);
    return rows;
  }, [tablesQuery.data, search, section]);

  const transferCandidates = useMemo(() => {
    return (tablesQuery.data ?? []).filter((t) => t.status === "available" && !t.activeOrder);
  }, [tablesQuery.data]);

  const reservationsByTable = useMemo(() => {
    const map = new Map<string, ReservationRow>();
    const rows = Array.isArray(reservationsQuery.data) ? reservationsQuery.data : [];
    for (const r of rows) {
      if (!r.tableId) continue;
      if (["cancelled", "no_show", "completed"].includes(r.status)) continue;
      map.set(r.tableId, r);
    }
    return map;
  }, [reservationsQuery.data]);

  const floorCanvasSize = useMemo(() => computeFloorCanvasSize(filtered), [filtered]);

  const arriveMutation = useMutation({
    mutationFn: async (reservationId: string) =>
      (await api.patch<ReservationRow>(`/reservations/${reservationId}`, { status: "arrived" })).data,
    onSuccess: (row) => {
      if (!outletId) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, row.reservationDate) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      setReservedPopover(null);
      emitToast("Marked arrived.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view the floor plan.</p>;
  }

  const onTileClick = (t: TableRow, el: HTMLElement) => {
    if (t.status === "occupied" && t.activeOrder) {
      setPopover({ table: t, anchor: el });
      return;
    }
    if (t.status === "occupied" && !t.activeOrder) {
      const reservation = reservationsByTable.get(t.id);
      navigate("/app/orders/new", {
        state: {
          replaceCart: true,
          serviceMode: "dine_in",
          tableId: t.id,
          tableName: t.tableName,
          reservationGuestName: reservation?.guestName,
          reservationPartySize: reservation?.partySize,
        },
      });
      return;
    }
    if (t.status === "reserved") {
      const reservation = reservationsByTable.get(t.id);
      if (reservation) {
        setReservedPopover({ table: t, anchor: el });
        return;
      }
      // If stuck as reserved but no active reservation, treat as available
      navigate("/app/orders/new", {
        state: {
          replaceCart: true,
          serviceMode: "dine_in",
          tableId: t.id,
          tableName: t.tableName,
        },
      });
      return;
    }
    if (t.status === "available") {
      navigate("/app/orders/new", {
        state: {
          replaceCart: true,
          serviceMode: "dine_in",
          tableId: t.id,
          tableName: t.tableName,
        },
      });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-title font-semibold text-primary">Floor plan</h1>
        <p className="mt-1 text-body text-muted">Table status updates in real time.</p>
      </div>
      <div className="flex min-h-[calc(100vh-var(--app-topbar-height)-10rem)] gap-4">
      <aside className="flex w-36 shrink-0 flex-col gap-1 border-r border-border pr-3">
        <p className="mb-2 text-label font-semibold uppercase tracking-wide text-muted">Section</p>
        <button
          type="button"
          onClick={() => setSection("all")}
          className={cn(
            "rounded-lg px-2 py-2 text-left text-body transition-colors",
            section === "all" ? "bg-accent/15 font-medium text-accent" : "text-muted hover:bg-surface",
          )}
        >
          All
        </button>
        {sectionRows.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSection(s)}
            className={cn(
              "rounded-lg px-2 py-2 text-left text-body transition-colors",
              section === s ? "bg-accent/15 font-medium text-accent" : "text-muted hover:bg-surface",
            )}
          >
            {s}
          </button>
        ))}
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <Input
            placeholder="Search tables..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-md sm:flex-1"
            aria-label="Search tables"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                navigate("/app/orders/new", {
                  state: { replaceCart: true, serviceMode: "takeaway", tableId: null, tableName: null },
                })
              }
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
              New take-away
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                navigate("/app/orders/new", {
                  state: { replaceCart: true, serviceMode: "delivery", tableId: null, tableName: null },
                })
              }
            >
              <Truck className="h-4 w-4" strokeWidth={1.75} />
              New delivery
            </Button>
          </div>
        </div>

        {tablesQuery.isLoading ? (
          <p className="text-body text-muted">Loading tables…</p>
        ) : filtered.length === 0 ? (
          <p className="text-body text-muted">No tables match your filters.</p>
        ) : (
          <div className="overflow-auto rounded-xl border border-border bg-card/40">
            <div
              className="relative"
              style={{
                minWidth: floorCanvasSize.minWidth,
                minHeight: floorCanvasSize.minHeight,
                backgroundImage: "radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)",
                backgroundSize: "12px 12px",
              }}
            >
              {filtered.map((t) => {
                const g = FLOOR_GRID_UNIT_PX;
                const box = getFloorTileBox(t.shape);
                return (
                  <div
                    key={t.id}
                    className="absolute"
                    style={{
                      left: t.posX * g,
                      top: t.posY * g,
                      width: box.w,
                      height: box.h,
                    }}
                  >
                    <FloorTile
                      table={t}
                      reservation={reservationsByTable.get(t.id) ?? null}
                      onClick={onTileClick}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {popover ? (
        <OccupiedTablePopover
          table={popover.table}
          anchorEl={popover.anchor}
          onClose={() => setPopover(null)}
          onTransfer={() => {
            setTransferSource(popover.table);
            setPopover(null);
          }}
          onViewOrder={() => {
            const oid = popover.table.activeOrder?.orderId;
            if (oid) navigate(`/app/orders/${oid}`);
            setPopover(null);
          }}
        />
      ) : null}
      {reservedPopover ? (
        <ReservedTablePopover
          table={reservedPopover.table}
          reservation={reservationsByTable.get(reservedPopover.table.id) ?? null}
          anchorEl={reservedPopover.anchor}
          loading={arriveMutation.isPending}
          onClose={() => setReservedPopover(null)}
          onArrive={() => {
            const r = reservationsByTable.get(reservedPopover.table.id);
            if (r) arriveMutation.mutate(r.id);
          }}
        />
      ) : null}

      {transferSource ? (
        <TransferTableModal
          open
          outletId={outletId}
          sourceTable={transferSource}
          candidates={transferCandidates.filter((c) => c.id !== transferSource.id)}
          onClose={() => setTransferSource(null)}
          onSuccess={() => setTransferSource(null)}
        />
      ) : null}
      </div>
    </div>
  );
}

function FloorTile({
  table,
  reservation,
  onClick,
}: {
  table: TableRow;
  reservation: ReservationRow | null;
  onClick: (t: TableRow, el: HTMLElement) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const isOrphanedReserved = table.status === "reserved" && !reservation;
  const visualStatus = isOrphanedReserved ? "available" : table.status;
  const st = TABLE_STATUS_STYLES[visualStatus];
  const { borderRadius, isCircle } = getFloorTileBox(table.shape);

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onClick(table, ref.current!)}
      style={
        isCircle
          ? { width: "100%", height: "100%", borderRadius, aspectRatio: "1 / 1" }
          : { width: "100%", height: "100%", borderRadius: "0.75rem" }
      }
      className={cn(
        "relative flex flex-col overflow-hidden border-2 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        TABLE_TILE_TRANSITION,
        st.tile,
        isCircle
          ? "max-w-full items-center justify-center p-2 text-center"
          : "p-3 text-left",
      )}
    >
      {isCircle ? (
        <span className="line-clamp-2 max-w-full px-1 text-sm font-semibold leading-tight text-primary">
          {table.tableName}
        </span>
      ) : (
        <span className="line-clamp-2 text-body font-semibold leading-tight text-primary">{table.tableName}</span>
      )}
      <span className={cn("text-muted", isCircle ? "mt-0.5 text-[10px]" : "mt-0.5 text-label")}>
        {table.capacity} seats
      </span>
      {!isCircle && table.status === "reserved" && reservation ? (
        <span className="line-clamp-2 text-label text-primary">
          {reservation.guestName} · {reservation.reservationTime}
        </span>
      ) : null}
      <TableTileStatusRow
        table={table}
        statusOverride={visualStatus}
        layout={isCircle ? "circle" : "default"}
        className={isCircle ? "text-[10px]" : undefined}
      />
    </button>
  );
}

function ReservedTablePopover({
  table,
  reservation,
  anchorEl,
  loading,
  onClose,
  onArrive,
}: {
  table: TableRow;
  reservation: ReservationRow | null;
  anchorEl: HTMLElement | null;
  loading?: boolean;
  onClose: () => void;
  onArrive: () => void;
}) {
  const popRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t)) return;
      if (anchorEl?.contains(t)) return;
      onClose();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [anchorEl, onClose]);

  const rect = anchorEl?.getBoundingClientRect();
  const top = rect ? rect.bottom + 8 : 0;
  const left = rect ? Math.min(rect.left, window.innerWidth - 280) : 0;

  return (
    <div
      ref={popRef}
      className="fixed z-[160] w-72 rounded-xl border border-border bg-card p-4 shadow-xl"
      style={{ top, left: Math.max(8, left) }}
      role="dialog"
    >
      <p className="text-label font-semibold uppercase tracking-wide text-muted">{table.tableName}</p>
      {reservation ? (
        <>
          <p className="mt-1 text-body font-medium text-primary">{reservation.guestName}</p>
          <p className="text-label text-muted">
            {reservation.partySize} guests · {reservation.reservationTime}
          </p>
          <Button type="button" size="sm" className="mt-3 w-full" loading={loading} onClick={onArrive}>
            Arrive
          </Button>
        </>
      ) : (
        <p className="mt-1 text-body text-muted">Reserved table.</p>
      )}
    </div>
  );
}
