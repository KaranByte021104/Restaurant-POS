import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { emitToast } from "../../lib/toastBus";
import { queryKeys } from "../../lib/queryKeys";
import { kdsApi } from "../../lib/kdsApi";
import { KDS_STATION_DEFAULT_KEY, getOutletIdFromKdsToken } from "../../lib/kdsStorage";
import { useKdsSocketEvent } from "../../hooks/useKdsSocketEvent";
import { Button } from "../../components/ui/Button";
import { BackButton } from "../../components/ui/BackButton";
import { KitchenTicketCard } from "./KitchenTicketCard";
import { KitchenSettingsPopover } from "./KitchenSettingsPopover";
import { normalizeQueueResponse, uniqueStations } from "./kitchenQueueUtils";
function readStationDefault() {
    try {
        return localStorage.getItem(KDS_STATION_DEFAULT_KEY) ?? "all";
    }
    catch {
        return "all";
    }
}
export function KitchenQueueView({ outletLabel, primeAudio, playPing, onLogout, audioEnabled, onAudioEnabledChange, }) {
    const outletId = getOutletIdFromKdsToken();
    const queryClient = useQueryClient();
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [stationFilter, setStationFilter] = useState(readStationDefault);
    const [view, setView] = useState("queue");
    const [tickets, setTickets] = useState([]);
    const [exiting, setExiting] = useState(new Map());
    const [entering, setEntering] = useState(new Set());
    const [slaExtraUrgent, setSlaExtraUrgent] = useState(new Set());
    const [bumpedRows, setBumpedRows] = useState([]);
    const [busyItem, setBusyItem] = useState(null);
    useEffect(() => {
        const id = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(id);
    }, []);
    const stationKey = stationFilter === "all" ? "__all__" : stationFilter;
    const queueQuery = useQuery({
        queryKey: outletId ? queryKeys.kitchen.queue(outletId, stationKey) : ["kitchen", "none"],
        queryFn: async () => {
            const res = await kdsApi.get("/kitchen/queue", {
                params: stationFilter === "all" ? {} : { station: stationFilter },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
        refetchInterval: false,
    });
    useEffect(() => {
        if (queueQuery.data !== undefined) {
            setTickets(normalizeQueueResponse(queueQuery.data));
        }
    }, [queueQuery.data]);
    const stationPills = useMemo(() => {
        const u = uniqueStations(tickets);
        return ["all", ...u];
    }, [tickets]);
    const matchesStationFilter = useCallback((station) => {
        if (stationFilter === "all")
            return true;
        const a = (station ?? "Main").trim();
        const b = stationFilter.trim();
        return a === b;
    }, [stationFilter]);
    const invalidateQueue = useCallback(() => {
        if (!outletId)
            return;
        void queryClient.invalidateQueries({ queryKey: ["kitchen", "queue", outletId] });
    }, [outletId, queryClient]);
    useKdsSocketEvent("ORDER_CREATED", (p) => {
        if (!outletId)
            return;
        if (!matchesStationFilter(p.station))
            return;
        playPing();
        invalidateQueue();
    });
    useKdsSocketEvent("KOT_FIRED", (p) => {
        if (!outletId)
            return;
        if (!matchesStationFilter(p.station))
            return;
        playPing();
        invalidateQueue();
    });
    useKdsSocketEvent("ORDER_STATUS_UPDATED", (p) => {
        if (!outletId)
            return;
        if (p.outlet_id && p.outlet_id !== outletId)
            return;
        invalidateQueue();
    });
    useKdsSocketEvent("ORDER_ITEM_STATUS_UPDATED", (p) => {
        setTickets((prev) => prev.map((t) => {
            if (t.kitchenOrderId !== p.kitchenOrderId)
                return t;
            const items = t.items.map((it) => {
                const u = p.updatedItems.find((x) => x.orderItemId === it.orderItemId);
                return u ? { ...it, status: u.newStatus } : it;
            });
            return { ...t, status: p.newKitchenOrderStatus, items };
        }));
    });
    useKdsSocketEvent("KDS_ORDER_BUMPED", (p) => {
        setTickets((prev) => {
            const t = prev.find((x) => x.kitchenOrderId === p.kitchenOrderId);
            if (t) {
                const label = t.tableNameOrMode;
                const names = t.items.map((i) => i.name).join(", ");
                setBumpedRows((rows) => {
                    const next = [
                        {
                            kitchenOrderId: p.kitchenOrderId,
                            orderId: p.orderId,
                            bumpedAt: p.bumpedAt,
                            tableNameOrMode: label,
                            itemNames: names,
                        },
                        ...rows.filter((r) => r.kitchenOrderId !== p.kitchenOrderId),
                    ];
                    return next.slice(0, 20);
                });
            }
            return prev;
        });
        setExiting((s) => {
            const n = new Map(s);
            n.set(p.kitchenOrderId, p.reason || "manual");
            return n;
        });
        window.setTimeout(() => {
            setTickets((prev) => prev.filter((x) => x.kitchenOrderId !== p.kitchenOrderId));
            setExiting((s) => {
                const n = new Map(s);
                n.delete(p.kitchenOrderId);
                return n;
            });
        }, p.reason === "order_completed" ? 100 : 200);
    });
    useKdsSocketEvent("KDS_ORDER_RECALLED", (p) => {
        setEntering((s) => new Set(s).add(p.kitchenOrderId));
        setBumpedRows((rows) => rows.filter((r) => r.kitchenOrderId !== p.kitchenOrderId));
        invalidateQueue();
        window.setTimeout(() => {
            setEntering((s) => {
                const n = new Set(s);
                n.delete(p.kitchenOrderId);
                return n;
            });
        }, 220);
    });
    useKdsSocketEvent("KDS_SLA_BREACHED", (p) => {
        setSlaExtraUrgent((s) => new Set(s).add(p.kitchenOrderId));
    });
    const patchItem = useMutation({
        mutationFn: async ({ itemId, status }) => {
            await kdsApi.patch(`/kitchen/items/${itemId}/status`, { status });
        },
        onMutate: ({ itemId }) => setBusyItem(itemId),
        onSettled: () => setBusyItem(null),
        onError: (e) => emitToast(getApiErrorMessage(e)),
        onSuccess: () => invalidateQueue(),
    });
    const startTicket = useMutation({
        mutationFn: async (ticketId) => {
            await kdsApi.patch(`/kitchen/orders/${ticketId}/status`, { status: "preparing" });
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
        onSuccess: () => invalidateQueue(),
    });
    const bumpTicket = useMutation({
        mutationFn: async (ticketId) => {
            await kdsApi.post(`/kitchen/orders/${ticketId}/bump`);
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
        onSuccess: () => invalidateQueue(),
    });
    const recallTicket = useMutation({
        mutationFn: async ({ ticketId, reason }) => {
            await kdsApi.post(`/kitchen/orders/${ticketId}/recall`, { reason: reason ?? null });
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
        onSuccess: () => invalidateQueue(),
    });
    const onItemTap = (_ticket, orderItemId, status) => {
        if (status === "served")
            return;
        const next = status === "ready" ? "preparing" : "ready";
        if (next === "ready" && status === "pending")
            return;
        patchItem.mutate({ itemId: orderItemId, status: next });
    };
    const clock = useMemo(() => new Date(nowMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }), [nowMs]);
    return (_jsxs("div", { className: "flex min-h-screen flex-col bg-[hsl(var(--surface))] text-[hsl(var(--text-primary))]", children: [_jsxs("header", { className: "flex shrink-0 flex-wrap items-center gap-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3", children: [_jsx(BackButton, { fallback: "/app/orders", label: "Exit KDS" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("h1", { className: "truncate text-lg font-semibold text-[hsl(var(--text-primary))]", children: outletLabel }), _jsx("p", { className: "font-mono text-sm text-[hsl(var(--text-muted))] tabular-nums", children: clock })] }), _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: view === "queue" ? "primary" : "secondary", onClick: () => {
                                    primeAudio();
                                    setView("queue");
                                }, children: "Queue" }), _jsx(Button, { type: "button", size: "sm", variant: view === "bumped" ? "primary" : "secondary", onClick: () => {
                                    primeAudio();
                                    setView("bumped");
                                }, children: "Bumped" })] }), _jsx(KitchenSettingsPopover, { stationOptions: stationPills.filter((s) => s !== "all"), stationFilter: stationFilter, onStationDefaultChange: (v) => setStationFilter(v), audioEnabled: audioEnabled, onAudioEnabledChange: onAudioEnabledChange, onLogout: onLogout })] }), view === "queue" ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "flex flex-wrap gap-2 border-b border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-2", children: stationPills.map((s) => (_jsx("button", { type: "button", onClick: () => {
                                primeAudio();
                                setStationFilter(s);
                            }, className: `rounded-full px-4 py-2 text-sm font-semibold transition-colors ${stationFilter === s
                                ? "bg-[hsl(var(--accent))] text-white"
                                : "border border-[hsl(var(--border))] bg-[hsl(var(--surface))] text-[hsl(var(--text-primary))] hover:bg-black/[0.03]"}`, children: s === "all" ? "All" : s }, s))) }), queueQuery.isError ? (_jsx("p", { className: "p-6 text-danger", children: "Could not load kitchen queue." })) : (_jsxs("div", { className: "grid flex-1 auto-rows-fr gap-4 p-4", style: { gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }, children: [tickets.map((t) => (_jsx(KitchenTicketCard, { ticket: t, nowMs: nowMs, forceUrgent: slaExtraUrgent.has(t.kitchenOrderId), isExiting: exiting.has(t.kitchenOrderId), exitReason: exiting.get(t.kitchenOrderId), isEntering: entering.has(t.kitchenOrderId), recallBanner: entering.has(t.kitchenOrderId), busyItemId: busyItem, onPrimeAudio: primeAudio, onItemTap: (id, st) => onItemTap(t, id, st), onStart: () => startTicket.mutate(t.kitchenOrderId), onBump: () => bumpTicket.mutate(t.kitchenOrderId), startLoading: startTicket.isPending, bumpLoading: bumpTicket.isPending }, t.kitchenOrderId))), !tickets.length && !queueQuery.isLoading ? (_jsx("p", { className: "col-span-full py-16 text-center text-lg text-[hsl(var(--text-muted))]", children: "No tickets in queue." })) : null] }))] })) : (_jsx("div", { className: "flex-1 overflow-y-auto p-4", children: _jsx("ul", { className: "mx-auto max-w-3xl space-y-2", children: bumpedRows.length === 0 ? (_jsx("li", { className: "py-12 text-center text-[hsl(var(--text-muted))]", children: "No bumped orders yet." })) : (bumpedRows.map((r) => (_jsxs("li", { className: "flex flex-col gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 shadow-[var(--shadow-soft)] sm:flex-row sm:items-center sm:justify-between", children: [_jsxs("div", { children: [_jsx("p", { className: "text-lg font-semibold text-[hsl(var(--text-primary))]", children: r.tableNameOrMode }), _jsxs("p", { className: "text-sm text-[hsl(var(--text-muted))]", children: ["Bumped ", new Date(r.bumpedAt).toLocaleString(), " \u00B7 ", r.itemNames] })] }), _jsx(Button, { type: "button", size: "md", className: "h-12 shrink-0 px-6", loading: recallTicket.isPending, onClick: () => {
                                    primeAudio();
                                    recallTicket.mutate({ ticketId: r.kitchenOrderId });
                                }, children: "Recall" })] }, r.kitchenOrderId)))) }) }))] }));
}
