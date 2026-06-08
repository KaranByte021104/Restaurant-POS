import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { DateRangePicker } from "../ui/DateRangePicker";
import { Button } from "../ui/Button";
export function ReportLayout({ title, description, dateRange, onDateRangeChange, onExport, isExporting, extraControls, children, }) {
    return (_jsxs("div", { className: "mx-auto w-full max-w-6xl space-y-4", children: [_jsxs("div", { className: "flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: title }), description ? _jsx("p", { className: "mt-1 max-w-xl text-body text-muted", children: description }) : null] }), _jsxs("div", { className: "flex flex-wrap items-center gap-2 sm:justify-end", children: [_jsx(DateRangePicker, { value: dateRange, onChange: onDateRangeChange }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", loading: isExporting, onClick: () => void onExport(), children: "Export CSV" })] })] }), extraControls ? _jsx("div", { className: "-mt-2 flex flex-wrap gap-3", children: extraControls }) : null, children] }));
}
