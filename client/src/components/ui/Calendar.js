import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { eachDayOfInterval, endOfMonth, endOfWeek, format, isAfter, isBefore, isSameDay, isSameMonth, max as dateMax, min as dateMin, startOfDay, startOfMonth, startOfWeek, } from "date-fns";
import { cn } from "../../lib/cn";
/** One month grid — shared by `DateRangePicker` and `DatePicker`. */
export function CalendarMonth({ monthAnchor, selectedStart, selectedEnd, onPick }) {
    const start = startOfWeek(startOfMonth(monthAnchor), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(monthAnchor), { weekStartsOn: 0 });
    const days = eachDayOfInterval({ start, end });
    const weekLabels = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
    const inRange = (d) => {
        if (!selectedStart || !selectedEnd)
            return false;
        const a = startOfDay(dateMin([selectedStart, selectedEnd]));
        const b = startOfDay(dateMax([selectedStart, selectedEnd]));
        const x = startOfDay(d);
        return (isAfter(x, a) || isSameDay(x, a)) && (isBefore(x, b) || isSameDay(x, b));
    };
    return (_jsxs("div", { className: "w-[min(100%,280px)]", children: [_jsx("p", { className: "mb-2 text-center text-body font-semibold text-primary", children: format(monthAnchor, "MMMM yyyy") }), _jsx("div", { className: "grid grid-cols-7 gap-0.5 text-center text-label text-muted", children: weekLabels.map((w) => (_jsx("span", { className: "py-1", children: w }, w))) }), _jsx("div", { className: "grid grid-cols-7 gap-0.5", children: days.map((d) => {
                    const outside = !isSameMonth(d, monthAnchor);
                    const startSel = selectedStart && isSameDay(d, selectedStart);
                    const endSel = selectedEnd && isSameDay(d, selectedEnd);
                    const mid = inRange(d) && !startSel && !endSel;
                    return (_jsx("button", { type: "button", disabled: outside, onClick: () => onPick(d), className: cn("relative flex h-8 items-center justify-center rounded-md text-body transition-colors", outside && "text-muted/40", !outside && "text-primary hover:bg-accent/15", mid && "bg-accent/10", (startSel || endSel) && "bg-accent font-semibold text-white hover:bg-accent"), children: format(d, "d") }, d.toISOString()));
                }) })] }));
}
