import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo } from "react";
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = ["00", "15", "30", "45"];
/** Hour + minute dropdowns (15-min steps). Sprint 14. */
export function TimePicker({ value, onChange, className }) {
    const [h, m] = useMemo(() => {
        if (!value || !/^\d{1,2}:\d{2}$/.test(value))
            return ["09", "00"];
        const [hh, mm] = value.split(":");
        const hour = hh.padStart(2, "0");
        const minute = MINUTES.includes(mm) ? mm : "00";
        return [hour, minute];
    }, [value]);
    const setPart = (nextH, nextM) => {
        onChange(`${nextH}:${nextM}`);
    };
    return (_jsxs("div", { className: className ? className : "flex flex-wrap items-end gap-2", children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Hour" }), _jsx("select", { className: "rounded-lg border border-border bg-card px-3 py-2 text-body text-primary", value: h, onChange: (e) => setPart(e.target.value, m), children: HOURS.map((hour) => (_jsx("option", { value: hour, children: hour }, hour))) })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Minute" }), _jsx("select", { className: "rounded-lg border border-border bg-card px-3 py-2 text-body text-primary", value: m, onChange: (e) => setPart(h, e.target.value), children: MINUTES.map((min) => (_jsx("option", { value: min, children: min }, min))) })] })] }));
}
