import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
/** JS weekday: 0 = Sunday … 6 = Saturday (matches API `activeDays`). */
const ORDER = [
    { value: 1, label: "Mon" },
    { value: 2, label: "Tue" },
    { value: 3, label: "Wed" },
    { value: 4, label: "Thu" },
    { value: 5, label: "Fri" },
    { value: 6, label: "Sat" },
    { value: 0, label: "Sun" },
];
/** Multi-select weekday pills (Sprint 14 — reusable with operating hours styling). */
export function DaySelector({ value, onChange, className }) {
    const set = new Set(value);
    const toggle = (d) => {
        const next = new Set(set);
        if (next.has(d))
            next.delete(d);
        else
            next.add(d);
        onChange([...next].sort((a, b) => a - b));
    };
    return (_jsx("div", { className: cn("flex flex-wrap gap-2", className), children: ORDER.map(({ value: d, label }) => {
            const on = set.has(d);
            return (_jsx("button", { type: "button", onClick: () => toggle(d), className: cn("rounded-full border px-3 py-1.5 text-body transition-colors", on
                    ? "border-accent bg-accent/15 text-accent ring-1 ring-inset ring-accent/30"
                    : "border-border bg-card text-primary"), children: label }, d));
        }) }));
}
