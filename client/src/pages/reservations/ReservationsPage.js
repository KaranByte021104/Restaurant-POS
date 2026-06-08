import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addMonths, format, isBefore, isSameDay, parseISO, startOfDay, startOfMonth, } from "date-fns";
import { ChevronLeft, ChevronRight, Eye, Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
const statusColor = {
    pending: "bg-surface border-border text-muted",
    confirmed: "bg-accent/10 border-accent/40 text-accent",
    arrived: "bg-amber-100 border-amber-200 text-amber-900",
    seated: "bg-emerald-100 border-emerald-200 text-emerald-900",
    completed: "bg-slate-100 border-slate-200 text-slate-700",
    no_show: "bg-danger/10 border-danger/30 text-danger opacity-70",
    cancelled: "bg-danger/10 border-danger/30 text-danger opacity-70",
};
const transitionMap = {
    pending: ["confirmed", "cancelled", "no_show"],
    confirmed: ["arrived", "cancelled", "no_show"],
    arrived: ["seated", "cancelled", "no_show"],
    seated: ["completed", "cancelled", "no_show"],
    completed: [],
    no_show: [],
    cancelled: [],
};
function monthKey(d) {
    return format(d, "yyyy-MM");
}
function dateKey(d) {
    return format(d, "yyyy-MM-dd");
}
function heatClass(count) {
    if (count >= 8)
        return "bg-accent";
    if (count >= 4)
        return "bg-accent/60";
    if (count >= 1)
        return "bg-accent/30";
    return "";
}
function toStatusLabel(s) {
    return s === "no_show" ? "No-show" : s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
function defaultDurationFromPreferences(pref) {
    const p = pref;
    return typeof p?.defaultReservationSlotMinutes === "number" ? p.defaultReservationSlotMinutes : 60;
}
export function ReservationsPage() {
    const outletId = useEffectiveOutletId();
    const canManageReservations = usePermission("can_manage_reservations");
    const queryClient = useQueryClient();
    const [selectedDate, setSelectedDate] = useState(startOfDay(new Date()));
    const [monthAnchor, setMonthAnchor] = useState(startOfMonth(new Date()));
    const [formOpen, setFormOpen] = useState(false);
    const [detailOpenId, setDetailOpenId] = useState(null);
    const [editing, setEditing] = useState(null);
    const month = monthKey(monthAnchor);
    const date = dateKey(selectedDate);
    const calendarQuery = useQuery({
        queryKey: outletId ? queryKeys.reservations.calendar(outletId, month) : ["reservationsCalendar", "none"],
        queryFn: async () => (await api.get("/reservations/calendar", { params: { month } })).data,
        enabled: Boolean(outletId && canManageReservations),
    });
    const dayQuery = useQuery({
        queryKey: outletId ? queryKeys.reservations.list(outletId, date) : ["reservations", "none"],
        queryFn: async () => (await api.get("/reservations", { params: { date } })).data,
        enabled: Boolean(outletId && canManageReservations),
    });
    useSocketEvent("RESERVATION_UPDATED", (payload) => {
        if (!outletId || payload?.outlet_id !== outletId || !payload.reservation)
            return;
        const updated = payload.reservation;
        const d = updated.reservationDate;
        queryClient.setQueryData(queryKeys.reservations.list(outletId, d), (old) => {
            const rows = old ?? [];
            const idx = rows.findIndex((r) => r.id === updated.id);
            if (idx < 0)
                return [...rows, updated].sort((a, b) => a.reservationTime.localeCompare(b.reservationTime));
            const next = [...rows];
            next[idx] = updated;
            return next;
        });
        const m = d.slice(0, 7);
        void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, m) });
    });
    // Keep tables data in sync so the floor plan thumbnail and table assignments update automatically
    useSocketEvent("TABLE_STATUS_UPDATED", (payload) => {
        if (!outletId || payload?.outlet_id !== outletId || !payload.table)
            return;
        void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
    });
    const reservations = dayQuery.data ?? [];
    const counts = useMemo(() => {
        const c = { total: reservations.length, confirmed: 0, arrived: 0, pending: 0 };
        for (const r of reservations) {
            if (r.status === "confirmed")
                c.confirmed += 1;
            if (r.status === "arrived")
                c.arrived += 1;
            if (r.status === "pending")
                c.pending += 1;
        }
        return c;
    }, [reservations]);
    function invalidateForDate(d) {
        if (!outletId)
            return;
        void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, d) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, d.slice(0, 7)) });
    }
    const transitionMutation = useMutation({
        mutationFn: async ({ id, status, reason }) => {
            const body = { status };
            if (reason)
                body.reason = reason;
            const res = await api.patch(`/reservations/${id}`, body);
            return res.data;
        },
        onSuccess: (row) => {
            invalidateForDate(row.reservationDate);
            emitToast(`Reservation updated to ${toStatusLabel(row.status)}`, "info");
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    if (!canManageReservations) {
        return _jsx("p", { className: "text-body text-muted", children: "You do not have permission to manage reservations." });
    }
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to manage reservations." });
    }
    return (_jsxs("div", { className: "flex min-h-[calc(100vh-var(--app-topbar-height)-6rem)] gap-4", children: [_jsxs("aside", { className: "w-[280px] shrink-0 rounded-xl border border-border bg-card p-4", children: [_jsxs("div", { className: "mb-3 flex items-center justify-between", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: () => setMonthAnchor((m) => addMonths(m, -1)), children: _jsx(ChevronLeft, { className: "h-4 w-4" }) }), _jsx("p", { className: "text-body font-semibold text-primary", children: format(monthAnchor, "MMMM yyyy") }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: () => setMonthAnchor((m) => addMonths(m, 1)), children: _jsx(ChevronRight, { className: "h-4 w-4" }) })] }), _jsx(MonthCalendarPanel, { monthAnchor: monthAnchor, selectedDate: selectedDate, rows: calendarQuery.data ?? [], onPick: (d) => {
                            setSelectedDate(startOfDay(d));
                            setMonthAnchor(startOfMonth(d));
                        } }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", className: "mt-3 w-full", onClick: () => {
                            const now = startOfDay(new Date());
                            setSelectedDate(now);
                            setMonthAnchor(startOfMonth(now));
                        }, children: "Today" })] }), _jsxs("section", { className: "min-w-0 flex-1 space-y-4", children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: format(selectedDate, "EEEE, d MMMM") }), _jsxs("p", { className: "text-body text-muted", children: [counts.total, " reservations \u00B7 ", counts.confirmed, " confirmed \u00B7 ", counts.arrived, " arrived \u00B7 ", counts.pending, " pending"] })] }), _jsxs(Button, { type: "button", className: "gap-1", onClick: () => {
                                    setEditing(null);
                                    setFormOpen(true);
                                }, children: [_jsx(Plus, { className: "h-4 w-4" }), "Add reservation"] })] }), _jsx(DayTimeline, { reservations: reservations }), dayQuery.isLoading ? (_jsx("div", { className: "flex justify-center py-10", children: _jsx(Spinner, {}) })) : (_jsxs(Table, { columnTemplate: "96px minmax(150px,1fr) 80px 130px 110px 130px minmax(160px,1.1fr) 120px", className: "overflow-visible", children: [_jsxs(UiTableRow, { header: true, children: [_jsx(TableCell, { children: "Time" }), _jsx(TableCell, { children: "Guest" }), _jsx(TableCell, { children: "Party" }), _jsx(TableCell, { children: "Table" }), _jsx(TableCell, { children: "Status" }), _jsx(TableCell, { children: "Phone" }), _jsx(TableCell, { children: "Requests" }), _jsx(TableCell, { children: "Actions" })] }), reservations.map((r) => (_jsxs(UiTableRow, { children: [_jsx(TableCell, { children: r.reservationTime }), _jsx(TableCell, { className: "font-medium", children: r.guestName }), _jsx(TableCell, { children: r.partySize }), _jsx(TableCell, { children: r.tableName ?? "Unassigned" }), _jsx(TableCell, { children: _jsx(Badge, { className: cn("capitalize", statusColor[r.status]), children: toStatusLabel(r.status) }) }), _jsx(TableCell, { children: r.guestPhone }), _jsx(TableCell, { title: r.specialRequests ?? "", className: "truncate", children: r.specialRequests ? r.specialRequests : _jsx("span", { className: "text-muted", children: "\u2014" }) }), _jsx(TableCell, { children: _jsxs("div", { className: "flex items-center gap-1", children: [_jsx(DropdownMenu, { trigger: _jsx("span", { className: "text-label", children: "Status" }), items: transitionMap[r.status].map((s) => ({
                                                        label: toStatusLabel(s),
                                                        onClick: () => {
                                                            void transitionMutation.mutateAsync({ id: r.id, status: s });
                                                        },
                                                    })) }), _jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface hover:text-primary", onClick: () => {
                                                        setEditing(r);
                                                        setFormOpen(true);
                                                    }, title: "Edit", children: _jsx(Pencil, { className: "h-4 w-4" }) }), _jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface hover:text-primary", onClick: () => setDetailOpenId(r.id), title: "View", children: _jsx(Eye, { className: "h-4 w-4" }) })] }) })] }, r.id)))] }))] }), formOpen ? (_jsx(ReservationFormSlideOver, { isOpen: formOpen, onClose: () => setFormOpen(false), outletId: outletId, selectedDate: selectedDate, editing: editing, onDone: () => {
                    setFormOpen(false);
                    void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, date) });
                    void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, month) });
                } })) : null, detailOpenId ? (_jsx(ReservationDetailSlideOver, { reservationId: detailOpenId, outletId: outletId, onClose: () => setDetailOpenId(null) })) : null] }));
}
function MonthCalendarPanel({ monthAnchor, selectedDate, rows, onPick, }) {
    const start = startOfMonth(monthAnchor);
    const daysInMonth = Number(format(addMonths(start, 1), "d")) - 1 || 31;
    const weekDay = new Date(start).getDay();
    const cells = Array.from({ length: weekDay + daysInMonth }, (_, idx) => {
        if (idx < weekDay)
            return null;
        const day = idx - weekDay + 1;
        return new Date(Date.UTC(start.getFullYear(), start.getMonth(), day));
    });
    const map = new Map(rows.map((r) => [r.date, r]));
    return (_jsxs("div", { children: [_jsx("div", { className: "mb-1 grid grid-cols-7 text-center text-label text-muted", children: ["S", "M", "T", "W", "T", "F", "S"].map((d) => _jsx("span", { children: d }, d)) }), _jsx("div", { className: "grid grid-cols-7 gap-1", children: cells.map((d, i) => d ? (_jsxs("button", { type: "button", onClick: () => onPick(d), className: cn("flex h-9 flex-col items-center justify-center rounded-md text-label transition-colors", isSameDay(d, selectedDate) ? "bg-accent text-white" : "text-primary hover:bg-surface", isSameDay(startOfDay(new Date()), d) && !isSameDay(d, selectedDate) && "bg-accent/10", isBefore(startOfDay(d), startOfDay(new Date())) && !isSameDay(d, startOfDay(new Date())) && "text-muted/70"), children: [_jsx("span", { children: format(d, "d") }), (() => {
                            const row = map.get(dateKey(d));
                            const cls = heatClass(row?.reservationCount ?? 0);
                            return cls ? _jsx("span", { className: cn("mt-0.5 h-1.5 w-1.5 rounded-full", cls) }) : null;
                        })()] }, i)) : (_jsx("span", {}, i))) })] }));
}
function DayTimeline({ reservations }) {
    return (_jsxs("div", { className: "rounded-xl border border-border bg-card p-3", children: [_jsx("p", { className: "mb-2 text-label font-semibold uppercase tracking-wide text-muted", children: "Timeline" }), _jsxs("div", { className: "space-y-2", children: [reservations.map((r) => (_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "w-14 text-label text-muted", children: r.reservationTime }), _jsxs("div", { className: cn("min-w-0 rounded-md border px-2 py-1 text-body", statusColor[r.status]), style: { width: `${Math.max(140, Math.min(420, r.slotDurationMinutes * 3))}px` }, children: [_jsx("span", { className: "font-medium", children: r.guestName }), " \u00B7 ", r.partySize, " pax"] })] }, r.id))), reservations.length === 0 ? _jsx("p", { className: "text-body text-muted", children: "No reservations for this day." }) : null] })] }));
}
function ReservationFormSlideOver({ isOpen, onClose, outletId, selectedDate, editing, onDone, }) {
    const queryClient = useQueryClient();
    const [guestName, setGuestName] = useState(editing?.guestName ?? "");
    const [guestPhone, setGuestPhone] = useState(editing?.guestPhone ?? "");
    const [guestEmail, setGuestEmail] = useState(editing?.guestEmail ?? "");
    const [partySize, setPartySize] = useState(editing?.partySize ?? 2);
    const [reservationDate, setReservationDate] = useState(editing ? parseISO(`${editing.reservationDate}T00:00:00Z`) : selectedDate);
    const [slotDuration, setSlotDuration] = useState(editing?.slotDurationMinutes ?? 60);
    const [selectedTime, setSelectedTime] = useState(editing?.reservationTime ?? null);
    const [specialRequests, setSpecialRequests] = useState(editing?.specialRequests ?? "");
    const [selectedTableId, setSelectedTableId] = useState(editing?.tableId ?? null);
    const [customerId, setCustomerId] = useState(editing?.customerId ?? "");
    const [debouncedPartySize, setDebouncedPartySize] = useState(partySize);
    useEffect(() => {
        const id = window.setTimeout(() => setDebouncedPartySize(partySize), 500);
        return () => window.clearTimeout(id);
    }, [partySize]);
    const date = reservationDate ? dateKey(reservationDate) : "";
    const availabilityQuery = useQuery({
        queryKey: queryKeys.reservations.availability(outletId, date, debouncedPartySize, slotDuration),
        queryFn: async () => (await api.get("/reservations/availability", {
            params: { date, partySize: debouncedPartySize, duration: slotDuration },
        })).data,
        enabled: Boolean(date && debouncedPartySize > 0),
    });
    const tablesQuery = useQuery({
        queryKey: queryKeys.tables(outletId),
        queryFn: async () => (await api.get("/tables")).data,
        enabled: Boolean(outletId),
    });
    const availableSlots = availabilityQuery.data?.slots ?? [];
    const availableSlotTimes = useMemo(() => availableSlots.filter((s) => s.availableTables.length > 0).map((s) => s.time), [availableSlots]);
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
            setSelectedTime(availableSlotTimes[0]);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [availableSlotTimes]);
    useEffect(() => {
        if (!selectedTime)
            return;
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
            if (!reservationDate || !selectedTime)
                throw new Error("Please select date and time slot.");
            if (!/^[6-9]\d{9}$/.test(guestPhone.trim()))
                throw new Error("Enter a valid 10-digit Indian mobile number.");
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
                return (await api.patch(`/reservations/${editing.id}`, payload)).data;
            }
            return (await api.post("/reservations", payload)).data;
        },
        onSuccess: (row) => {
            emitToast(`Reservation saved for ${row.reservationTime}`, "info");
            void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, row.reservationDate) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.calendar(outletId, row.reservationDate.slice(0, 7)) });
            onDone();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const availabilityReason = availabilityQuery.data?.reason === "outlet_closed"
        ? "Outlet is closed on this date."
        : availableSlotTimes.length === 0 && !availabilityQuery.isLoading
            ? "No available slots for this date / party size."
            : null;
    return (_jsx(SlideOver, { isOpen: isOpen, onClose: onClose, title: editing ? "Edit reservation" : "Add reservation", children: _jsxs("div", { className: "space-y-5", children: [editing && ["confirmed", "arrived", "seated", "completed"].includes(editing.status) ? (_jsx("div", { className: "rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-body text-warning", children: "Changing the time or table will not automatically notify the guest." })) : null, _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-body font-semibold text-primary", children: "Guest details" }), _jsx(Input, { label: "Guest name", value: guestName, onChange: (e) => setGuestName(e.target.value) }), _jsx(Input, { label: "Phone", value: guestPhone, onChange: (e) => setGuestPhone(e.target.value.replace(/\D/g, "").slice(0, 10)) }), _jsx(Input, { label: "Email (optional)", value: guestEmail, onChange: (e) => setGuestEmail(e.target.value) })] }), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-body font-semibold text-primary", children: "Booking details" }), _jsx(DatePicker, { value: reservationDate, onChange: setReservationDate }), _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "text-label text-muted", children: "Duration" }), _jsx(Input, { className: "w-28", type: "number", min: 15, max: 180, step: 15, value: String(slotDuration), onChange: (e) => setSlotDuration(Math.max(15, Number(e.target.value) || 60)) }), _jsx("span", { className: "text-label text-muted", children: "minutes" })] }), _jsx(TimeSlotGrid, { slots: availableSlots, selectedTime: selectedTime, onSelect: setSelectedTime }), availabilityQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(availabilityQuery.error) })) : null, availabilityReason ? _jsx("p", { className: "text-body text-muted", children: availabilityReason }) : null] }), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-body font-semibold text-primary", children: "Party details" }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => setPartySize((n) => Math.max(1, n - 1)), children: "\u2212" }), _jsx("span", { className: "w-10 text-center font-semibold", children: partySize }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => setPartySize((n) => n + 1), children: "+" })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Special requests (optional)" }), _jsx("textarea", { className: "mt-1 min-h-[4rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary", value: specialRequests, onChange: (e) => setSpecialRequests(e.target.value) })] })] }), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-body font-semibold text-primary", children: "Table assignment (optional)" }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => {
                                const slot = availableSlots.find((s) => s.time === selectedTime);
                                if (!slot?.availableTables?.length)
                                    return;
                                const best = [...slot.availableTables].sort((a, b) => a.capacity - b.capacity)[0];
                                setSelectedTableId(best?.tableId ?? null);
                            }, children: "Auto-assign" }), _jsx(FloorPlanThumbnail, { tables: tablesQuery.data ?? [], availableTableIds: new Set((availableSlots.find((s) => s.time === selectedTime)?.availableTables ?? []).map((t) => t.tableId)), selectedTableId: selectedTableId, onSelect: setSelectedTableId })] }), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-body font-semibold text-primary", children: "Link customer (optional)" }), _jsx(Input, { label: "Customer ID", value: customerId, onChange: (e) => setCustomerId(e.target.value), placeholder: "Paste customer ID (search integration in Sprint 20)" })] }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancel" }), _jsx(Button, { type: "button", loading: saveMutation.isPending, disabled: availabilityQuery.isLoading || (!editing && availableSlotTimes.length === 0), onClick: () => saveMutation.mutate(), children: editing ? "Save changes" : "Create reservation" })] })] }) }));
}
function FloorPlanThumbnail({ tables, availableTableIds, selectedTableId, onSelect, }) {
    return (_jsx("div", { className: "rounded-lg border border-border bg-surface/20 p-2", children: _jsx("div", { className: "max-h-56 overflow-auto", children: _jsx("div", { className: "origin-top-left scale-50", style: { width: 640 }, children: _jsx("div", { className: "grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2", children: tables.map((t) => {
                        const box = getFloorTileBox(t.shape);
                        const selectable = availableTableIds.has(t.id);
                        const selected = selectedTableId === t.id;
                        return (_jsxs("button", { type: "button", disabled: !selectable, onClick: () => onSelect(selected ? null : t.id), className: cn("border-2 p-2 text-left text-xs", TABLE_STATUS_STYLES[t.status].tile, selectable ? "cursor-pointer" : "opacity-60", selected && "ring-2 ring-accent"), style: { width: box.w, minHeight: box.h, borderRadius: t.shape === "circle" ? box.borderRadius : "0.65rem" }, title: selectable ? `${t.tableName} (${t.capacity})` : `${t.tableName} unavailable`, children: [_jsx("p", { className: "font-semibold", children: t.tableName }), _jsxs("p", { children: [t.capacity, " seats"] })] }, t.id));
                    }) }) }) }) }));
}
function ReservationDetailSlideOver({ reservationId, outletId, onClose, }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState("");
    const detailQuery = useQuery({
        queryKey: queryKeys.reservations.detail(reservationId),
        queryFn: async () => (await api.get(`/reservations/${reservationId}`)).data,
    });
    const row = detailQuery.data;
    const transitionMutation = useMutation({
        mutationFn: async (input) => {
            const res = await api.patch(`/reservations/${reservationId}`, input);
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
        return (_jsx(SlideOver, { isOpen: true, onClose: onClose, title: "Reservation", children: _jsx("div", { className: "flex justify-center py-8", children: _jsx(Spinner, {}) }) }));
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
    return (_jsxs(SlideOver, { isOpen: true, onClose: onClose, title: "Reservation details", children: [_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsx("h3", { className: "text-title font-semibold text-primary", children: row.guestName }), _jsx(Badge, { className: statusColor[row.status], children: toStatusLabel(row.status) })] }), _jsxs("p", { className: "text-body text-muted", children: ["Party size: ", row.partySize] }), _jsxs("div", { className: "rounded-lg border border-border p-3", children: [_jsxs("p", { className: "text-body text-primary", children: [format(parseISO(`${row.reservationDate}T00:00:00Z`), "dd MMM yyyy"), " \u00B7 ", row.reservationTime, " \u00B7 ", row.slotDurationMinutes, " min"] }), _jsxs("p", { className: "text-body text-muted", children: ["Table: ", row.tableName ?? "Unassigned"] }), row.specialRequests ? _jsx("p", { className: "mt-2 rounded bg-warning/10 px-2 py-1 text-body text-warning", children: row.specialRequests }) : null] }), row.customerName ? (_jsxs("div", { className: "rounded-lg border border-border p-3", children: [_jsx("p", { className: "text-body font-medium text-primary", children: row.customerName }), _jsx("p", { className: "text-label text-muted", children: row.customerMobile ?? "No mobile" }), _jsx(Link, { to: "/app/customers", className: "mt-1 inline-block text-label text-accent hover:underline", children: "View Customer" })] })) : null, _jsx(StatusTimeline, { steps: steps }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [next ? (_jsx(Button, { type: "button", loading: transitionMutation.isPending, onClick: () => transitionMutation.mutate({ status: next }), children: next === "confirmed" ? "Confirm Reservation" : next === "arrived" ? "Mark Arrived" : next === "seated" ? "Seat Guest" : "Mark Completed" })) : null, (row.status === "confirmed" || row.status === "arrived") ? (_jsx(Button, { type: "button", variant: "secondary", loading: transitionMutation.isPending, onClick: () => transitionMutation.mutate({ status: "no_show" }), children: "Mark No-Show" })) : null, !["completed", "cancelled"].includes(row.status) ? (_jsx(Button, { type: "button", variant: "ghost", className: "text-danger hover:bg-danger/10", onClick: () => setCancelOpen(true), children: "Cancel Reservation" })) : null] })] }), cancelOpen ? (_jsx(Modal, { open: true, title: "Cancel reservation", onClose: () => setCancelOpen(false), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setCancelOpen(false), children: "Back" }), _jsx(Button, { type: "button", variant: "destructive", loading: transitionMutation.isPending, onClick: () => {
                                if (!cancelReason.trim()) {
                                    emitToast("Please enter a reason.", "info");
                                    return;
                                }
                                transitionMutation.mutate({ status: "cancelled", reason: cancelReason.trim() });
                                setCancelOpen(false);
                            }, children: "Confirm cancel" })] }), children: _jsx(Input, { label: "Reason", value: cancelReason, onChange: (e) => setCancelReason(e.target.value) }) })) : null] }));
}
