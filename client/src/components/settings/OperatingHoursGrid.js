import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
const DAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export function buildDefaultWeek() {
    return DAY_LABELS.map((_, i) => ({
        day_of_week: i + 1,
        open_time: "09:00",
        close_time: "22:00",
        is_closed: false,
    }));
}
export function mergeHoursWithWeek(apiRows) {
    const byDay = new Map(apiRows.map((r) => [r.day_of_week, r]));
    return buildDefaultWeek().map((d) => {
        const hit = byDay.get(d.day_of_week);
        return hit
            ? {
                day_of_week: hit.day_of_week,
                open_time: hit.open_time.length >= 5 ? hit.open_time.slice(0, 5) : hit.open_time,
                close_time: hit.close_time.length >= 5 ? hit.close_time.slice(0, 5) : hit.close_time,
                is_closed: hit.is_closed,
            }
            : d;
    });
}
export function OperatingHoursGrid({ value, onChange, onSave, saving }) {
    const updateRow = (day, patch) => {
        onChange(value.map((row) => (row.day_of_week === day ? { ...row, ...patch } : row)));
    };
    return (_jsxs("div", { className: "flex flex-col gap-3", children: [_jsx("div", { className: "flex flex-col gap-2", children: value.map((row) => (_jsxs("div", { className: "grid grid-cols-[minmax(0,1.1fr)_minmax(0,0.75fr)_minmax(0,0.75fr)_auto] items-end gap-2 rounded-lg border border-border bg-surface/40 p-3", children: [_jsx("span", { className: "pb-2 text-body font-medium text-primary", children: DAY_LABELS[row.day_of_week - 1] ?? `Day ${row.day_of_week}` }), _jsx(Input, { label: "Open", type: "time", value: row.open_time, disabled: row.is_closed, onChange: (e) => updateRow(row.day_of_week, { open_time: e.target.value }) }), _jsx(Input, { label: "Close", type: "time", value: row.close_time, disabled: row.is_closed, onChange: (e) => updateRow(row.day_of_week, { close_time: e.target.value }) }), _jsxs("label", { className: "flex flex-col gap-1 pb-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Closed" }), _jsx("input", { type: "checkbox", className: "h-4 w-4 accent-accent", checked: row.is_closed, onChange: (e) => updateRow(row.day_of_week, { is_closed: e.target.checked }) })] })] }, row.day_of_week))) }), _jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "button", onClick: onSave, loading: saving, children: "Save hours" }) })] }));
}
