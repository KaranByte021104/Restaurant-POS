import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bike, ShoppingBag, Table } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "../../components/ui/Button";
import { courseLabel, elapsedLabel } from "./kitchenQueueUtils";
function ServiceIcon({ mode }) {
    if (mode === "takeaway")
        return _jsx(ShoppingBag, { className: "h-6 w-6 shrink-0", strokeWidth: 2, "aria-hidden": true });
    if (mode === "delivery")
        return _jsx(Bike, { className: "h-6 w-6 shrink-0", strokeWidth: 2, "aria-hidden": true });
    return _jsx(Table, { className: "h-6 w-6 shrink-0", strokeWidth: 2, "aria-hidden": true });
}
function statusBandClass(status) {
    if (status === "received")
        return "border-t-[6px] border-blue-600 bg-blue-50";
    if (status === "preparing" || status === "partially_ready")
        return "border-t-[6px] border-amber-500 bg-amber-50";
    if (status === "ready")
        return "border-t-[6px] border-emerald-600 bg-emerald-50";
    return "border-t-[6px] border-[hsl(var(--border))] bg-[hsl(var(--card))]";
}
export function KitchenTicketCard({ ticket, nowMs, forceUrgent, isExiting, exitReason, isEntering, recallBanner, busyItemId, onPrimeAudio, onItemTap, onStart, onBump, startLoading, bumpLoading, }) {
    const urgent = Boolean(ticket.isUrgent || forceUrgent);
    const elapsed = elapsedLabel(ticket.receivedAt, nowMs);
    return (_jsxs("article", { className: cn("flex flex-col overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-[var(--shadow-soft)]", statusBandClass(ticket.status), isExiting && (exitReason === "order_completed" ? "animate-kds-card-exit-fast" : "animate-kds-card-exit"), isEntering && "animate-kds-card-enter"), children: [recallBanner ? (_jsx("div", { className: "bg-amber-100 px-3 py-2 text-center text-base font-semibold text-amber-950", children: "Recalled \u2014 check order" })) : null, _jsxs("header", { className: "flex items-start gap-3 px-4 pb-3 pt-4 text-[hsl(var(--text-primary))]", children: [_jsx("span", { className: "text-[hsl(var(--accent))]", children: _jsx(ServiceIcon, { mode: ticket.serviceMode }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("h2", { className: "truncate text-2xl font-bold leading-tight text-[hsl(var(--text-primary))]", children: ticket.tableNameOrMode }), _jsx("p", { className: cn("mt-1 font-mono text-xl font-semibold tabular-nums", urgent ? "kds-urgent-pulse text-red-600" : "text-[hsl(var(--text-muted))]"), children: elapsed })] })] }), _jsx("ul", { className: "flex flex-1 flex-col gap-1 border-t border-[hsl(var(--border))] px-2 py-2", children: ticket.items.map((it) => {
                    const cl = courseLabel(it.course);
                    const ready = it.status === "ready" || it.status === "served";
                    return (_jsx("li", { children: _jsxs("button", { type: "button", disabled: busyItemId === it.orderItemId, onClick: () => {
                                onPrimeAudio();
                                onItemTap(it.orderItemId, it.status);
                            }, className: cn("flex w-full min-h-[48px] items-start gap-3 rounded-xl px-3 py-2 text-left transition-opacity", "hover:bg-[hsl(var(--surface))] active:bg-black/[0.04]", busyItemId === it.orderItemId && "opacity-50"), children: [_jsx("span", { className: "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--accent))] text-lg font-bold text-white", children: it.quantity }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [cl ? (_jsx("span", { className: "rounded-full bg-[hsl(var(--border))] px-2 py-0.5 text-xs font-semibold uppercase text-[hsl(var(--text-muted))]", children: cl })) : null, _jsx("span", { className: cn("text-lg font-semibold text-[hsl(var(--text-primary))]", ready && "line-through opacity-60"), children: it.name })] }), it.variantName ? (_jsx("p", { className: "mt-0.5 text-sm text-[hsl(var(--text-muted))]", children: it.variantName })) : null, it.addonNames.length ? (_jsx("p", { className: "mt-0.5 text-xs text-[hsl(var(--text-muted))]", children: it.addonNames.join(", ") })) : null, it.notes?.trim() ? (_jsx("p", { className: "mt-2 rounded-lg bg-amber-100 px-2 py-1.5 text-sm text-amber-950", children: it.notes })) : null] })] }) }, it.orderItemId));
                }) }), _jsxs("footer", { className: "mt-auto flex flex-col gap-2 border-t border-[hsl(var(--border))] p-3", children: [ticket.status === "received" ? (_jsx(Button, { type: "button", size: "md", className: "h-14 w-full text-lg", loading: startLoading, onClick: () => {
                            onPrimeAudio();
                            onStart();
                        }, children: "Start" })) : null, ticket.status === "ready" ? (_jsx(Button, { type: "button", size: "md", className: "h-14 w-full text-lg", loading: bumpLoading, onClick: () => {
                            onPrimeAudio();
                            onBump();
                        }, children: "Bump" })) : null] })] }));
}
