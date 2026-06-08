import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useId, useRef, useState } from "react";
import { addMonths, format, isBefore, startOfDay, startOfMonth } from "date-fns";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "./Button";
import { CalendarMonth } from "./Calendar";
export function DateRangePicker({ value, onChange, className }) {
    const popId = useId();
    const [open, setOpen] = useState(false);
    const [leftMonth, setLeftMonth] = useState(() => startOfMonth(value.from ?? new Date()));
    const [draftFrom, setDraftFrom] = useState(null);
    const wrapRef = useRef(null);
    useEffect(() => {
        if (value.from)
            setLeftMonth(startOfMonth(value.from));
    }, [value.from]);
    useEffect(() => {
        if (!open)
            return;
        const onDown = (e) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target))
                setOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [open]);
    const label = value.from && value.to
        ? `${format(value.from, "MMM d, yyyy")} – ${format(value.to, "MMM d, yyyy")}`
        : value.from
            ? `${format(value.from, "MMM d, yyyy")} – …`
            : "Date range";
    const onPickDay = (d) => {
        const day = startOfDay(d);
        if (!draftFrom) {
            setDraftFrom(day);
            return;
        }
        const from = isBefore(day, draftFrom) ? day : draftFrom;
        const to = isBefore(day, draftFrom) ? draftFrom : day;
        onChange({ from, to });
        setDraftFrom(null);
        setOpen(false);
    };
    return (_jsxs("div", { ref: wrapRef, className: cn("relative inline-block", className), children: [_jsxs(Button, { type: "button", variant: "secondary", size: "sm", className: "gap-2", "aria-expanded": open, "aria-controls": popId, onClick: () => setOpen((o) => !o), children: [_jsx(CalendarRange, { className: "h-4 w-4", strokeWidth: 1.75 }), label] }), open ? (_jsxs("div", { id: popId, className: "absolute left-0 top-full z-[200] mt-2 rounded-xl border border-border bg-card p-4 shadow-lg", children: [_jsxs("div", { className: "mb-3 flex items-center justify-between gap-2", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", "aria-label": "Previous month", onClick: () => setLeftMonth((m) => addMonths(m, -1)), children: _jsx(ChevronLeft, { className: "h-4 w-4" }) }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: () => {
                                    setDraftFrom(null);
                                    onChange({ from: null, to: null });
                                }, children: "Clear" }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", "aria-label": "Next month", onClick: () => setLeftMonth((m) => addMonths(m, 1)), children: _jsx(ChevronRight, { className: "h-4 w-4" }) })] }), _jsx(CalendarMonth, { monthAnchor: leftMonth, selectedStart: draftFrom ?? value.from, selectedEnd: draftFrom ? draftFrom : value.to, onPick: onPickDay }), _jsx("p", { className: "mt-3 text-label text-muted", children: "Select start date, then end date." })] })) : null] }));
}
