import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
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
import { computeFloorCanvasSize, FLOOR_GRID_UNIT_PX, getFloorTileBox, } from "../../lib/floorPlanGeometry";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
export function FloorPlanPage() {
    const navigate = useNavigate();
    const outletId = useEffectiveOutletId();
    const [section, setSection] = useState("all");
    const [search, setSearch] = useState("");
    const [popover, setPopover] = useState(null);
    const [reservedPopover, setReservedPopover] = useState(null);
    const [transferSource, setTransferSource] = useState(null);
    const queryClient = useQueryClient();
    useTablesRealtime(outletId ?? undefined);
    // Real-time reservation updates so table tiles reflect cancel/complete/status changes instantly
    useSocketEvent("RESERVATION_UPDATED", (payload) => {
        if (!outletId || payload?.outlet_id !== outletId || !payload.reservation)
            return;
        const updated = payload.reservation;
        const d = updated.reservationDate;
        queryClient.setQueryData(queryKeys.reservations.list(outletId, d), (old) => {
            const rows = old ?? [];
            const idx = rows.findIndex((r) => r.id === updated.id);
            if (idx < 0)
                return [...rows, updated];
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
            const res = await api.get("/tables");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const sectionsQuery = useQuery({
        queryKey: outletId ? [...queryKeys.tables(outletId), "sections"] : ["tables", "sections", "none"],
        queryFn: async () => {
            const res = await api.get("/tables/sections");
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
            const res = await api.get("/reservations", { params: { date: today } });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const filtered = useMemo(() => {
        let rows = tablesQuery.data ?? [];
        const q = search.trim().toLowerCase();
        if (q)
            rows = rows.filter((t) => t.tableName.toLowerCase().includes(q));
        if (section !== "all")
            rows = rows.filter((t) => (t.section ?? "") === section);
        return rows;
    }, [tablesQuery.data, search, section]);
    const transferCandidates = useMemo(() => {
        return (tablesQuery.data ?? []).filter((t) => t.status === "available" && !t.activeOrder);
    }, [tablesQuery.data]);
    const reservationsByTable = useMemo(() => {
        const map = new Map();
        const rows = Array.isArray(reservationsQuery.data) ? reservationsQuery.data : [];
        for (const r of rows) {
            if (!r.tableId)
                continue;
            if (["cancelled", "no_show", "completed"].includes(r.status))
                continue;
            map.set(r.tableId, r);
        }
        return map;
    }, [reservationsQuery.data]);
    const floorCanvasSize = useMemo(() => computeFloorCanvasSize(filtered), [filtered]);
    const arriveMutation = useMutation({
        mutationFn: async (reservationId) => (await api.patch(`/reservations/${reservationId}`, { status: "arrived" })).data,
        onSuccess: (row) => {
            if (!outletId)
                return;
            void queryClient.invalidateQueries({ queryKey: queryKeys.reservations.list(outletId, row.reservationDate) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
            setReservedPopover(null);
            emitToast("Marked arrived.", "info");
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to view the floor plan." });
    }
    const onTileClick = (t, el) => {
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
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Floor plan" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Table status updates in real time." })] }), _jsxs("div", { className: "flex min-h-[calc(100vh-var(--app-topbar-height)-10rem)] gap-4", children: [_jsxs("aside", { className: "flex w-36 shrink-0 flex-col gap-1 border-r border-border pr-3", children: [_jsx("p", { className: "mb-2 text-label font-semibold uppercase tracking-wide text-muted", children: "Section" }), _jsx("button", { type: "button", onClick: () => setSection("all"), className: cn("rounded-lg px-2 py-2 text-left text-body transition-colors", section === "all" ? "bg-accent/15 font-medium text-accent" : "text-muted hover:bg-surface"), children: "All" }), sectionRows.map((s) => (_jsx("button", { type: "button", onClick: () => setSection(s), className: cn("rounded-lg px-2 py-2 text-left text-body transition-colors", section === s ? "bg-accent/15 font-medium text-accent" : "text-muted hover:bg-surface"), children: s }, s)))] }), _jsxs("div", { className: "min-w-0 flex-1 space-y-4", children: [_jsxs("div", { className: "flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between", children: [_jsx(Input, { placeholder: "Search tables...", value: search, onChange: (e) => setSearch(e.target.value), className: "max-w-md sm:flex-1", "aria-label": "Search tables" }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsxs(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => navigate("/app/orders/new", {
                                                    state: { replaceCart: true, serviceMode: "takeaway", tableId: null, tableName: null },
                                                }), children: [_jsx(ShoppingBag, { className: "h-4 w-4", strokeWidth: 1.75 }), "New take-away"] }), _jsxs(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => navigate("/app/orders/new", {
                                                    state: { replaceCart: true, serviceMode: "delivery", tableId: null, tableName: null },
                                                }), children: [_jsx(Truck, { className: "h-4 w-4", strokeWidth: 1.75 }), "New delivery"] })] })] }), tablesQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading tables\u2026" })) : filtered.length === 0 ? (_jsx("p", { className: "text-body text-muted", children: "No tables match your filters." })) : (_jsx("div", { className: "overflow-auto rounded-xl border border-border bg-card/40", children: _jsx("div", { className: "relative", style: {
                                        minWidth: floorCanvasSize.minWidth,
                                        minHeight: floorCanvasSize.minHeight,
                                        backgroundImage: "radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)",
                                        backgroundSize: "12px 12px",
                                    }, children: filtered.map((t) => {
                                        const g = FLOOR_GRID_UNIT_PX;
                                        const box = getFloorTileBox(t.shape);
                                        return (_jsx("div", { className: "absolute", style: {
                                                left: t.posX * g,
                                                top: t.posY * g,
                                                width: box.w,
                                                height: box.h,
                                            }, children: _jsx(FloorTile, { table: t, reservation: reservationsByTable.get(t.id) ?? null, onClick: onTileClick }) }, t.id));
                                    }) }) }))] }), popover ? (_jsx(OccupiedTablePopover, { table: popover.table, anchorEl: popover.anchor, onClose: () => setPopover(null), onTransfer: () => {
                            setTransferSource(popover.table);
                            setPopover(null);
                        }, onViewOrder: () => {
                            const oid = popover.table.activeOrder?.orderId;
                            if (oid)
                                navigate(`/app/orders/${oid}`);
                            setPopover(null);
                        } })) : null, reservedPopover ? (_jsx(ReservedTablePopover, { table: reservedPopover.table, reservation: reservationsByTable.get(reservedPopover.table.id) ?? null, anchorEl: reservedPopover.anchor, loading: arriveMutation.isPending, onClose: () => setReservedPopover(null), onArrive: () => {
                            const r = reservationsByTable.get(reservedPopover.table.id);
                            if (r)
                                arriveMutation.mutate(r.id);
                        } })) : null, transferSource ? (_jsx(TransferTableModal, { open: true, outletId: outletId, sourceTable: transferSource, candidates: transferCandidates.filter((c) => c.id !== transferSource.id), onClose: () => setTransferSource(null), onSuccess: () => setTransferSource(null) })) : null] })] }));
}
function FloorTile({ table, reservation, onClick, }) {
    const ref = useRef(null);
    const isOrphanedReserved = table.status === "reserved" && !reservation;
    const visualStatus = isOrphanedReserved ? "available" : table.status;
    const st = TABLE_STATUS_STYLES[visualStatus];
    const { borderRadius, isCircle } = getFloorTileBox(table.shape);
    return (_jsxs("button", { ref: ref, type: "button", onClick: () => onClick(table, ref.current), style: isCircle
            ? { width: "100%", height: "100%", borderRadius, aspectRatio: "1 / 1" }
            : { width: "100%", height: "100%", borderRadius: "0.75rem" }, className: cn("relative flex flex-col overflow-hidden border-2 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background", TABLE_TILE_TRANSITION, st.tile, isCircle
            ? "max-w-full items-center justify-center p-2 text-center"
            : "p-3 text-left"), children: [isCircle ? (_jsx("span", { className: "line-clamp-2 max-w-full px-1 text-sm font-semibold leading-tight text-primary", children: table.tableName })) : (_jsx("span", { className: "line-clamp-2 text-body font-semibold leading-tight text-primary", children: table.tableName })), _jsxs("span", { className: cn("text-muted", isCircle ? "mt-0.5 text-[10px]" : "mt-0.5 text-label"), children: [table.capacity, " seats"] }), !isCircle && table.status === "reserved" && reservation ? (_jsxs("span", { className: "line-clamp-2 text-label text-primary", children: [reservation.guestName, " \u00B7 ", reservation.reservationTime] })) : null, _jsx(TableTileStatusRow, { table: table, statusOverride: visualStatus, layout: isCircle ? "circle" : "default", className: isCircle ? "text-[10px]" : undefined })] }));
}
function ReservedTablePopover({ table, reservation, anchorEl, loading, onClose, onArrive, }) {
    const popRef = useRef(null);
    useEffect(() => {
        const onDoc = (e) => {
            const t = e.target;
            if (popRef.current?.contains(t))
                return;
            if (anchorEl?.contains(t))
                return;
            onClose();
        };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, [anchorEl, onClose]);
    const rect = anchorEl?.getBoundingClientRect();
    const top = rect ? rect.bottom + 8 : 0;
    const left = rect ? Math.min(rect.left, window.innerWidth - 280) : 0;
    return (_jsxs("div", { ref: popRef, className: "fixed z-[160] w-72 rounded-xl border border-border bg-card p-4 shadow-xl", style: { top, left: Math.max(8, left) }, role: "dialog", children: [_jsx("p", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: table.tableName }), reservation ? (_jsxs(_Fragment, { children: [_jsx("p", { className: "mt-1 text-body font-medium text-primary", children: reservation.guestName }), _jsxs("p", { className: "text-label text-muted", children: [reservation.partySize, " guests \u00B7 ", reservation.reservationTime] }), _jsx(Button, { type: "button", size: "sm", className: "mt-3 w-full", loading: loading, onClick: onArrive, children: "Arrive" })] })) : (_jsx("p", { className: "mt-1 text-body text-muted", children: "Reserved table." }))] }));
}
