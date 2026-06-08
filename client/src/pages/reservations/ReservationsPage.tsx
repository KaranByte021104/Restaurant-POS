import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addMonths,
  format,
  isBefore,
  isSameDay,
  parseISO,
  startOfDay,
  startOfMonth,
} from "date-fns";
import { ChevronLeft, ChevronRight, Eye, Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { usePermission } from "../../hooks/usePermission";
import { useSocketEvent } from "../../hooks/useSocketEvent";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { cn } from "../../lib/cn";
import { getFloorTileBox } from "../../lib/floorPlanGeometry";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { TABLE_STATUS_STYLES } from "../../constants/tableStatus";
import type { ReservationAvailability, ReservationCalendarDay, ReservationRow, ReservationStatus } from "../../types/reservations";
import type { TableRow } from "../../types/tables";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DatePicker } from "../../components/ui/DatePicker";
import { DropdownMenu } from "../../components/ui/DropdownMenu";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { StatusTimeline } from "../../components/ui/StatusTimeline";
import { Table, TableCell, TableRow as UiTableRow } from "../../components/ui/Table";
import { TimeSlotGrid } from "../../components/ui/TimeSlotGrid";

const statusColor: Record<ReservationStatus, string> = {
  pending: "bg-surface border-border text-muted",
  confirmed: "bg-accent/10 border-accent/40 text-accent",
  arrived: "bg-amber-100 border-amber-200 text-amber-900",
  seated: "bg-emerald-100 border-emerald-200 text-emerald-900",
  completed: "bg-slate-100 border-slate-200 text-slate-700",
  no_show: "bg-danger/10 border-danger/30 text-danger opacity-70",
  cancelled: "bg-danger/10 border-danger/30 text-danger opacity-70",
};

const transitionMap: Record<ReservationStatus, ReservationStatus[]> = {
  pending: ["confirmed", "cancelled", "no_show"],
  confirmed: ["arrived", "cancelled", "no_show"],
  arrived: ["seated", "cancelled", "no_show"],
  seated: ["completed", "cancelled", "no_show"],
  completed: [],
  no_show: [],
  cancelled: [],
};

function monthKey(d: Date): string {
  return format(d, "yyyy-MM");
}
function dateKey(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

function heatClass(count: number): string {
  if (count >= 8) return "bg-accent";
  if (count >= 4) return "bg-accent/60";
  if (count >= 1) return "bg-accent/30";
  return "";
}

function toStatusLabel(s: ReservationStatus): string {
  return s === "no_show" ? "No-show" : s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function defaultDurationFromPreferences(pref: unknown): number {
  const p = pref as { defaultReservationSlotMinutes?: number } | undefined;
  return typeof p?.defaultReservationSlotMinutes === "number" ? p.defaultReservationSlotMinutes : 60;
}

type ReservationSocketPayload = { outlet_id?: string; reservation?: ReservationRow };

export function ReservationsPage() {
  const outletId = useEffectiveOutletId();
  const canManageReservations = usePermission("can_manage_reservations");
  const queryClient = useQueryClient();

  const [selectedDate, setSelectedDate] = useState<Date>(startOfDay(new Date()));
  const [monthAnchor, setMonthAnchor] = useState<Date>(startOfMonth(new Date()));
  const [formOpen, setFormOpen] = useState(false);
  const [detailOpenId, setDetailOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ReservationRow | null>(null);

  const month = monthKey(monthAnchor);
  const date = dateKey(selectedDate);

  const calendarQuery = useQuery({
    queryKey: outletId ? queryKeys.reservations.calendar(outletId, month) : ["reservationsCalendar", "none"],
    queryFn: async () => (await api.get<ReservationCalendarDay[]>("/reservations/calendar", { params: { month } })).data,
    enabled: Boolean(outletId && canManageReservations),
  });

  const dayQuery = useQuery({
    queryKey: outletId ? queryKeys.reservations.list(outletId, date) : ["reservations", "none"],
    queryFn: async () => (await api.get<ReservationRow[]>("/reservations", { params: { date } })).data,
    enabled: Boolean(outletId && canManageReservations),
  });

  useSocketEvent<ReservationSocketPayload>("RESERVATION_UPDATED", (payload) => {
    if (!outletId || payload?.outlet_id !== outletId || !payload.reservation) return;
    const updated = payload.reservation;
    const d = updated.reservationDate;
    queryClient.setQueryData<ReservationRow[] | undefined>(queryKeys.reservations.list(outletId, d), (old) => {
      const rows = old ?? [];
      const idx = rows.findIndex((r) => r.id === updated.id);
      if (idx < 0) return [...rows, updated].sort((a, b) => a.reservationTime.localeCompare(b.reservationTime));
      const next = [...rows];
      next[idx] = updated;
      return next;
    });
    const m = d.slice(0, 7);
    void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, m) });
  });

  // Keep tables data in sync so the floor plan thumbnail and table assignments update automatically
  useSocketEvent<{ outlet_id?: string; table?: TableRow }>("TABLE_STATUS_UPDATED", (payload) => {
    if (!outletId || payload?.outlet_id !== outletId || !payload.table) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
  });

  const reservations = dayQuery.data ?? [];
  const counts = useMemo(() => {
    const c = { total: reservations.length, confirmed: 0, arrived: 0, pending: 0 };
    for (const r of reservations) {
      if (r.status === "confirmed") c.confirmed += 1;
      if (r.status === "arrived") c.arrived += 1;
      if (r.status === "pending") c.pending += 1;
    }
    return c;
  }, [reservations]);

  function invalidateForDate(d: string) {
    if (!outletId) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, d) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, d.slice(0, 7)) });
  }

  const transitionMutation = useMutation({
    mutationFn: async ({ id, status, reason }: { id: string; status: ReservationStatus; reason?: string }) => {
      const body: Record<string, unknown> = { status };
      if (reason) body.reason = reason;
      const res = await api.patch<ReservationRow>(`/reservations/${id}`, body);
      return res.data;
    },
    onSuccess: (row) => {
      invalidateForDate(row.reservationDate);
      emitToast(`Reservation updated to ${toStatusLabel(row.status)}`, "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  if (!canManageReservations) {
    return <p className="text-body text-muted">You do not have permission to manage reservations.</p>;
  }
  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to manage reservations.</p>;
  }

  return (
    <div className="flex min-h-[calc(100vh-var(--app-topbar-height)-6rem)] gap-4">
      <aside className="w-[280px] shrink-0 rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={() => setMonthAnchor((m) => addMonths(m, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <p className="text-body font-semibold text-primary">{format(monthAnchor, "MMMM yyyy")}</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMonthAnchor((m) => addMonths(m, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <MonthCalendarPanel
          monthAnchor={monthAnchor}
          selectedDate={selectedDate}
          rows={calendarQuery.data ?? []}
          onPick={(d) => {
            setSelectedDate(startOfDay(d));
            setMonthAnchor(startOfMonth(d));
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="mt-3 w-full"
          onClick={() => {
            const now = startOfDay(new Date());
            setSelectedDate(now);
            setMonthAnchor(startOfMonth(now));
          }}
        >
          Today
        </Button>
      </aside>

      <section className="min-w-0 flex-1 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-title font-semibold text-primary">{format(selectedDate, "EEEE, d MMMM")}</h1>
            <p className="text-body text-muted">
              {counts.total} reservations · {counts.confirmed} confirmed · {counts.arrived} arrived · {counts.pending} pending
            </p>
          </div>
          <Button
            type="button"
            className="gap-1"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add reservation
          </Button>
        </div>

        <DayTimeline reservations={reservations} />

        {dayQuery.isLoading ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : (
          <Table
            columnTemplate="96px minmax(150px,1fr) 80px 130px 110px 130px minmax(160px,1.1fr) 120px"
            className="overflow-visible"
          >
            <UiTableRow header>
              <TableCell>Time</TableCell>
              <TableCell>Guest</TableCell>
              <TableCell>Party</TableCell>
              <TableCell>Table</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Phone</TableCell>
              <TableCell>Requests</TableCell>
              <TableCell>Actions</TableCell>
            </UiTableRow>
            {reservations.map((r) => (
              <UiTableRow key={r.id}>
                <TableCell>{r.reservationTime}</TableCell>
                <TableCell className="font-medium">{r.guestName}</TableCell>
                <TableCell>{r.partySize}</TableCell>
                <TableCell>{r.tableName ?? "Unassigned"}</TableCell>
                <TableCell>
                  <Badge className={cn("capitalize", statusColor[r.status])}>{toStatusLabel(r.status)}</Badge>
                </TableCell>
                <TableCell>{r.guestPhone}</TableCell>
                <TableCell title={r.specialRequests ?? ""} className="truncate">
                  {r.specialRequests ? r.specialRequests : <span className="text-muted">—</span>}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <DropdownMenu
                      trigger={<span className="text-label">Status</span>}
                      items={transitionMap[r.status].map((s) => ({
                        label: toStatusLabel(s),
                        onClick: () => {
                          void transitionMutation.mutateAsync({ id: r.id, status: s });
                        },
                      }))}
                    />
                    <button
                      type="button"
                      className="rounded p-1 text-muted hover:bg-surface hover:text-primary"
                      onClick={() => {
                        setEditing(r);
                        setFormOpen(true);
                      }}
                      title="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="rounded p-1 text-muted hover:bg-surface hover:text-primary"
                      onClick={() => setDetailOpenId(r.id)}
                      title="View"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                </TableCell>
              </UiTableRow>
            ))}
          </Table>
        )}
      </section>

      {formOpen ? (
        <ReservationFormSlideOver
          isOpen={formOpen}
          onClose={() => setFormOpen(false)}
          outletId={outletId}
          selectedDate={selectedDate}
          editing={editing}
          onDone={() => {
            setFormOpen(false);
            void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, date) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, month) });
          }}
        />
      ) : null}

      {detailOpenId ? (
        <ReservationDetailSlideOver
          reservationId={detailOpenId}
          outletId={outletId}
          onClose={() => setDetailOpenId(null)}
        />
      ) : null}
    </div>
  );

}

function MonthCalendarPanel({
  monthAnchor,
  selectedDate,
  rows,
  onPick,
}: {
  monthAnchor: Date;
  selectedDate: Date;
  rows: ReservationCalendarDay[];
  onPick: (d: Date) => void;
}) {
  const start = startOfMonth(monthAnchor);
  const daysInMonth = Number(format(addMonths(start, 1), "d")) - 1 || 31;
  const weekDay = new Date(start).getDay();
  const cells = Array.from({ length: weekDay + daysInMonth }, (_, idx) => {
    if (idx < weekDay) return null;
    const day = idx - weekDay + 1;
    return new Date(Date.UTC(start.getFullYear(), start.getMonth(), day));
  });
  const map = new Map(rows.map((r) => [r.date, r]));
  return (
    <div>
      <div className="mb-1 grid grid-cols-7 text-center text-label text-muted">
        {["S", "M", "T", "W", "T", "F", "S"].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) =>
          d ? (
            <button
              key={i}
              type="button"
              onClick={() => onPick(d)}
              className={cn(
                "flex h-9 flex-col items-center justify-center rounded-md text-label transition-colors",
                isSameDay(d, selectedDate) ? "bg-accent text-white" : "text-primary hover:bg-surface",
                isSameDay(startOfDay(new Date()), d) && !isSameDay(d, selectedDate) && "bg-accent/10",
                isBefore(startOfDay(d), startOfDay(new Date())) && !isSameDay(d, startOfDay(new Date())) && "text-muted/70",
              )}
            >
              <span>{format(d, "d")}</span>
              {(() => {
                const row = map.get(dateKey(d));
                const cls = heatClass(row?.reservationCount ?? 0);
                return cls ? <span className={cn("mt-0.5 h-1.5 w-1.5 rounded-full", cls)} /> : null;
              })()}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </div>
  );
}

function DayTimeline({ reservations }: { reservations: ReservationRow[] }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="mb-2 text-label font-semibold uppercase tracking-wide text-muted">Timeline</p>
      <div className="space-y-2">
        {reservations.map((r) => (
          <div key={r.id} className="flex items-center gap-2">
            <span className="w-14 text-label text-muted">{r.reservationTime}</span>
            <div
              className={cn(
                "min-w-0 rounded-md border px-2 py-1 text-body",
                statusColor[r.status],
              )}
              style={{ width: `${Math.max(140, Math.min(420, r.slotDurationMinutes * 3))}px` }}
            >
              <span className="font-medium">{r.guestName}</span> · {r.partySize} pax
            </div>
          </div>
        ))}
        {reservations.length === 0 ? <p className="text-body text-muted">No reservations for this day.</p> : null}
      </div>
    </div>
  );
}

function ReservationFormSlideOver({
  isOpen,
  onClose,
  outletId,
  selectedDate,
  editing,
  onDone,
}: {
  isOpen: boolean;
  onClose: () => void;
  outletId: string;
  selectedDate: Date;
  editing: ReservationRow | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [guestName, setGuestName] = useState(editing?.guestName ?? "");
  const [guestPhone, setGuestPhone] = useState(editing?.guestPhone ?? "");
  const [guestEmail, setGuestEmail] = useState(editing?.guestEmail ?? "");
  const [partySize, setPartySize] = useState(editing?.partySize ?? 2);
  const [reservationDate, setReservationDate] = useState<Date | null>(
    editing ? parseISO(`${editing.reservationDate}T00:00:00Z`) : selectedDate,
  );
  const [slotDuration, setSlotDuration] = useState(editing?.slotDurationMinutes ?? 60);
  const [selectedTime, setSelectedTime] = useState<string | null>(editing?.reservationTime ?? null);
  const [specialRequests, setSpecialRequests] = useState(editing?.specialRequests ?? "");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(editing?.tableId ?? null);
  const [customerId, setCustomerId] = useState<string>(editing?.customerId ?? "");
  const [debouncedPartySize, setDebouncedPartySize] = useState(partySize);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedPartySize(partySize), 500);
    return () => window.clearTimeout(id);
  }, [partySize]);

  const date = reservationDate ? dateKey(reservationDate) : "";
  const availabilityQuery = useQuery({
    queryKey: queryKeys.reservations.availability(outletId, date, debouncedPartySize, slotDuration),
    queryFn: async () =>
      (await api.get<ReservationAvailability>("/reservations/availability", {
        params: { date, partySize: debouncedPartySize, duration: slotDuration },
      })).data,
    enabled: Boolean(date && debouncedPartySize > 0),
  });

  const tablesQuery = useQuery({
    queryKey: queryKeys.tables(outletId),
    queryFn: async () => (await api.get<TableRow[]>("/tables")).data,
    enabled: Boolean(outletId),
  });

  const availableSlots = availabilityQuery.data?.slots ?? [];
  const availableSlotTimes = useMemo(
    () => availableSlots.filter((s) => s.availableTables.length > 0).map((s) => s.time),
    [availableSlots],
  );

  useEffect(() => {
    if (availableSlotTimes.length === 0) {
      // When editing, keep the original time even if not in available slots
      // (the server will validate with excludeReservationId)
      if (!editing) {
        setSelectedTime(null);
        setSelectedTableId(null);
      }
      return;
    }
    // Only auto-select if nothing is selected yet
    if (!selectedTime) {
      setSelectedTime(availableSlotTimes[0]!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableSlotTimes]);

  useEffect(() => {
    if (!selectedTime) return;
    const slot = availableSlots.find((s) => s.time === selectedTime);
    if (!slot || slot.availableTables.length === 0) {
      setSelectedTableId(null);
      return;
    }
    if (!selectedTableId || !slot.availableTables.some((t) => t.tableId === selectedTableId)) {
      const best = [...slot.availableTables].sort((a, b) => a.capacity - b.capacity)[0];
      setSelectedTableId(best?.tableId ?? null);
    }
  }, [selectedTime, availableSlots, selectedTableId]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!reservationDate || !selectedTime) throw new Error("Please select date and time slot.");
      if (!/^[6-9]\d{9}$/.test(guestPhone.trim())) throw new Error("Enter a valid 10-digit Indian mobile number.");
      const payload = {
        guestName: guestName.trim(),
        guestPhone: guestPhone.trim(),
        guestEmail: guestEmail.trim() || null,
        partySize,
        reservationDate: date,
        reservationTime: selectedTime,
        slotDurationMinutes: slotDuration,
        tableId: selectedTableId,
        specialRequests: specialRequests.trim() || null,
        customerId: customerId.trim() || null,
      };
      if (editing) {
        return (await api.patch<ReservationRow>(`/reservations/${editing.id}`, payload)).data;
      }
      return (await api.post<ReservationRow>("/reservations", payload)).data;
    },
    onSuccess: (row) => {
      emitToast(`Reservation saved for ${row.reservationTime}`, "info");
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, row.reservationDate) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, row.reservationDate.slice(0, 7)) });
      onDone();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const availabilityReason =
    availabilityQuery.data?.reason === "outlet_closed"
      ? "Outlet is closed on this date."
      : availableSlotTimes.length === 0 && !availabilityQuery.isLoading
        ? "No available slots for this date / party size."
        : null;

  return (
    <SlideOver isOpen={isOpen} onClose={onClose} title={editing ? "Edit reservation" : "Add reservation"}>
      <div className="space-y-5">
        {editing && ["confirmed", "arrived", "seated", "completed"].includes(editing.status) ? (
          <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-body text-warning">
            Changing the time or table will not automatically notify the guest.
          </div>
        ) : null}
        <section className="space-y-3">
          <h3 className="text-body font-semibold text-primary">Guest details</h3>
          <Input label="Guest name" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
          <Input label="Phone" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} />
          <Input label="Email (optional)" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} />
        </section>

        <section className="space-y-3">
          <h3 className="text-body font-semibold text-primary">Booking details</h3>
          <DatePicker value={reservationDate} onChange={setReservationDate} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label text-muted">Duration</span>
            <Input
              className="w-28"
              type="number"
              min={15}
              max={180}
              step={15}
              value={String(slotDuration)}
              onChange={(e) => setSlotDuration(Math.max(15, Number(e.target.value) || 60))}
            />
            <span className="text-label text-muted">minutes</span>
          </div>
          <TimeSlotGrid slots={availableSlots} selectedTime={selectedTime} onSelect={setSelectedTime} />
          {availabilityQuery.isError ? (
            <p className="text-body text-danger">{getApiErrorMessage(availabilityQuery.error)}</p>
          ) : null}
          {availabilityReason ? <p className="text-body text-muted">{availabilityReason}</p> : null}
        </section>

        <section className="space-y-3">
          <h3 className="text-body font-semibold text-primary">Party details</h3>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setPartySize((n) => Math.max(1, n - 1))}>−</Button>
            <span className="w-10 text-center font-semibold">{partySize}</span>
            <Button type="button" variant="secondary" size="sm" onClick={() => setPartySize((n) => n + 1)}>+</Button>
          </div>
          <label className="block">
            <span className="text-label uppercase tracking-wide text-muted">Special requests (optional)</span>
            <textarea
              className="mt-1 min-h-[4rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary"
              value={specialRequests}
              onChange={(e) => setSpecialRequests(e.target.value)}
            />
          </label>
        </section>

        <section className="space-y-3">
          <h3 className="text-body font-semibold text-primary">Table assignment (optional)</h3>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              const slot = availableSlots.find((s) => s.time === selectedTime);
              if (!slot?.availableTables?.length) return;
              const best = [...slot.availableTables].sort((a, b) => a.capacity - b.capacity)[0];
              setSelectedTableId(best?.tableId ?? null);
            }}
          >
            Auto-assign
          </Button>
          <FloorPlanThumbnail
            tables={tablesQuery.data ?? []}
            availableTableIds={new Set((availableSlots.find((s) => s.time === selectedTime)?.availableTables ?? []).map((t) => t.tableId))}
            selectedTableId={selectedTableId}
            onSelect={setSelectedTableId}
          />
        </section>

        <section className="space-y-3">
          <h3 className="text-body font-semibold text-primary">Link customer (optional)</h3>
          <Input
            label="Customer ID"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            placeholder="Paste customer ID (search integration in Sprint 20)"
          />
        </section>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            loading={saveMutation.isPending}
            disabled={availabilityQuery.isLoading || (!editing && availableSlotTimes.length === 0)}
            onClick={() => saveMutation.mutate()}
          >
            {editing ? "Save changes" : "Create reservation"}
          </Button>
        </div>
      </div>
    </SlideOver>
  );
}

function FloorPlanThumbnail({
  tables,
  availableTableIds,
  selectedTableId,
  onSelect,
}: {
  tables: TableRow[];
  availableTableIds: Set<string>;
  selectedTableId: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface/20 p-2">
      <div className="max-h-56 overflow-auto">
        <div className="origin-top-left scale-50" style={{ width: 640 }}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
          {tables.map((t) => {
            const box = getFloorTileBox(t.shape);
            const selectable = availableTableIds.has(t.id);
            const selected = selectedTableId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                disabled={!selectable}
                onClick={() => onSelect(selected ? null : t.id)}
                className={cn(
                  "border-2 p-2 text-left text-xs",
                  TABLE_STATUS_STYLES[t.status].tile,
                  selectable ? "cursor-pointer" : "opacity-60",
                  selected && "ring-2 ring-accent",
                )}
                style={{ width: box.w, minHeight: box.h, borderRadius: t.shape === "circle" ? box.borderRadius : "0.65rem" }}
                title={selectable ? `${t.tableName} (${t.capacity})` : `${t.tableName} unavailable`}
              >
                <p className="font-semibold">{t.tableName}</p>
                <p>{t.capacity} seats</p>
              </button>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
}

function ReservationDetailSlideOver({
  reservationId,
  outletId,
  onClose,
}: {
  reservationId: string;
  outletId: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const detailQuery = useQuery({
    queryKey: queryKeys.reservations.detail(reservationId),
    queryFn: async () => (await api.get<ReservationRow>(`/reservations/${reservationId}`)).data,
  });

  const row = detailQuery.data;

  const transitionMutation = useMutation({
    mutationFn: async (input: { status: ReservationStatus; reason?: string }) => {
      const res = await api.patch<ReservationRow>(`/reservations/${reservationId}`, input);
      return res.data;
    },
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.detail(reservationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, r.reservationDate) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, r.reservationDate.slice(0, 7)) });
      if (r.status === "seated" && r.tableId) {
        navigate("/app/orders/new", {
          state: {
            replaceCart: true,
            serviceMode: "dine_in",
            tableId: r.tableId,
            tableName: r.tableName,
            reservationGuestName: r.guestName,
            reservationPartySize: r.partySize,
          },
        });
      }
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  if (!row) {
    return (
      <SlideOver isOpen onClose={onClose} title="Reservation">
        <div className="flex justify-center py-8"><Spinner /></div>
      </SlideOver>
    );
  }

  const next = transitionMap[row.status][0] ?? null;
  const steps = [
    { label: "Pending", completed: row.status !== "pending", current: row.status === "pending" },
    { label: "Confirmed", completed: ["arrived", "seated", "completed"].includes(row.status), current: row.status === "confirmed" },
    { label: "Arrived", completed: ["seated", "completed"].includes(row.status), current: row.status === "arrived" },
    { label: "Seated", completed: row.status === "completed", current: row.status === "seated" },
    { label: "Completed", completed: row.status === "completed", current: row.status === "completed" },
    ...(row.status === "cancelled" ? [{ label: "Cancelled", completed: false, current: true, danger: true }] : []),
    ...(row.status === "no_show" ? [{ label: "No-show", completed: false, current: true, danger: true }] : []),
  ];

  return (
    <SlideOver isOpen onClose={onClose} title="Reservation details">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-title font-semibold text-primary">{row.guestName}</h3>
          <Badge className={statusColor[row.status]}>{toStatusLabel(row.status)}</Badge>
        </div>
        <p className="text-body text-muted">Party size: {row.partySize}</p>

        <div className="rounded-lg border border-border p-3">
          <p className="text-body text-primary">
            {format(parseISO(`${row.reservationDate}T00:00:00Z`), "dd MMM yyyy")} · {row.reservationTime} · {row.slotDurationMinutes} min
          </p>
          <p className="text-body text-muted">Table: {row.tableName ?? "Unassigned"}</p>
          {row.specialRequests ? <p className="mt-2 rounded bg-warning/10 px-2 py-1 text-body text-warning">{row.specialRequests}</p> : null}
        </div>

        {row.customerName ? (
          <div className="rounded-lg border border-border p-3">
            <p className="text-body font-medium text-primary">{row.customerName}</p>
            <p className="text-label text-muted">{row.customerMobile ?? "No mobile"}</p>
            <Link to="/app/customers" className="mt-1 inline-block text-label text-accent hover:underline">View Customer</Link>
          </div>
        ) : null}

        <StatusTimeline steps={steps} />

        <div className="flex flex-wrap gap-2">
          {next ? (
            <Button type="button" loading={transitionMutation.isPending} onClick={() => transitionMutation.mutate({ status: next })}>
              {next === "confirmed" ? "Confirm Reservation" : next === "arrived" ? "Mark Arrived" : next === "seated" ? "Seat Guest" : "Mark Completed"}
            </Button>
          ) : null}
          {(row.status === "confirmed" || row.status === "arrived") ? (
            <Button type="button" variant="secondary" loading={transitionMutation.isPending} onClick={() => transitionMutation.mutate({ status: "no_show" })}>
              Mark No-Show
            </Button>
          ) : null}
          {!["completed", "cancelled"].includes(row.status) ? (
            <Button type="button" variant="ghost" className="text-danger hover:bg-danger/10" onClick={() => setCancelOpen(true)}>
              Cancel Reservation
            </Button>
          ) : null}
        </div>
      </div>

      {cancelOpen ? (
        <Modal
          open
          title="Cancel reservation"
          onClose={() => setCancelOpen(false)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setCancelOpen(false)}>Back</Button>
              <Button
                type="button"
                variant="destructive"
                loading={transitionMutation.isPending}
                onClick={() => {
                  if (!cancelReason.trim()) {
                    emitToast("Please enter a reason.", "info");
                    return;
                  }
                  transitionMutation.mutate({ status: "cancelled", reason: cancelReason.trim() });
                  setCancelOpen(false);
                }}
              >
                Confirm cancel
              </Button>
            </>
          }
        >
          <Input label="Reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </Modal>
      ) : null}
    </SlideOver>
  );
}

