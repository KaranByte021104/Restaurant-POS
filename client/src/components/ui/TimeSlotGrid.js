import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo } from "react";
import { cn } from "../../lib/cn";
function hourLabel(time) {
    const h = Number(time.slice(0, 2));
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12} ${ampm}`;
}
export function TimeSlotGrid({ slots, selectedTime, onSelect }) {
    const grouped = useMemo(() => {
        const map = new Map();
        for (const s of slots) {
            const key = s.time.slice(0, 2);
            const arr = map.get(key) ?? [];
            arr.push(s);
            map.set(key, arr);
        }
        return [...map.entries()];
    }, [slots]);
    return (_jsxs("div", { className: "max-h-64 space-y-3 overflow-auto rounded-lg border border-border bg-surface/30 p-3", children: [grouped.map(([hour, rows]) => (_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label font-medium text-muted", children: hourLabel(`${hour}:00`) }), _jsx("div", { className: "flex flex-wrap gap-2", children: rows.map((slot) => {
                            const availableCount = slot.availableTables.length;
                            const selected = selectedTime === slot.time;
                            return (_jsxs("button", { type: "button", disabled: availableCount === 0, onClick: () => onSelect(slot.time), className: cn("rounded-full border px-3 py-1.5 text-label transition-colors", selected
                                    ? "border-accent bg-accent text-white"
                                    : availableCount > 0
                                        ? "border-border bg-card text-primary hover:bg-surface"
                                        : "cursor-not-allowed border-border bg-surface text-muted/60"), title: availableCount > 0 ? `${availableCount} tables available` : "No table available", children: [slot.time, " \u00B7 ", availableCount] }, slot.time));
                        }) })] }, hour))), slots.length === 0 ? _jsx("p", { className: "text-body text-muted", children: "No slots available for the selected date." }) : null] }));
}
