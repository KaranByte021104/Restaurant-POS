import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useId, useRef, useState } from "react";
import { addMonths, format, startOfMonth } from "date-fns";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "./Button";
import { CalendarMonth } from "./Calendar";
export function DatePicker({ value, onChange, className, placeholder = "Pick date" }) {
    const popId = useId();
    const [open, setOpen] = useState(false);
    const [monthAnchor, setMonthAnchor] = useState(() => startOfMonth(value ?? new Date()));
    const wrapRef = useRef(null);
    useEffect(() => {
        if (value)
            setMonthAnchor(startOfMonth(value));
    }, [value]);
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
    const label = value ? format(value, "MMM d, yyyy") : placeholder;
    const onPickDay = (d) => {
        onChange(d);
        setOpen(false);
    };
    return (_jsxs("div", { ref: wrapRef, className: cn("relative inline-block", className), children: [_jsxs(Button, { type: "button", variant: "secondary", size: "sm", className: "gap-2", "aria-expanded": open, "aria-controls": popId, onClick: () => setOpen((o) => !o), children: [_jsx(CalendarIcon, { className: "h-4 w-4", strokeWidth: 1.75 }), label] }), open ? (_jsxs("div", { id: popId, className: "absolute left-0 top-full z-[200] mt-2 rounded-xl border border-border bg-card p-4 shadow-lg", children: [_jsxs("div", { className: "mb-3 flex items-center justify-between gap-2", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", "aria-label": "Previous month", onClick: () => setMonthAnchor((m) => addMonths(m, -1)), children: _jsx(ChevronLeft, { className: "h-4 w-4" }) }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: () => onChange(null), children: "Clear" }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", "aria-label": "Next month", onClick: () => setMonthAnchor((m) => addMonths(m, 1)), children: _jsx(ChevronRight, { className: "h-4 w-4" }) })] }), _jsx(CalendarMonth, { monthAnchor: monthAnchor, selectedStart: value, selectedEnd: null, onPick: onPickDay })] })) : null] }));
}
