import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card } from "../ui/Card";
import { cn } from "../../lib/cn";
export function MetricCard({ label, value, trend, valueClassName }) {
    const up = trend != null && trend.pct >= 0;
    return (_jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("p", { className: "text-label uppercase tracking-wide text-muted", children: label }), _jsxs("div", { className: "mt-1 flex flex-wrap items-end justify-between gap-2", children: [_jsx("p", { className: cn("text-heading font-semibold tabular-nums text-primary", valueClassName), children: value }), trend != null ? (_jsxs("span", { className: cn("inline-flex items-center gap-0.5 text-label tabular-nums", up ? "text-success" : "text-danger"), children: [up ? _jsx(ArrowUpRight, { className: "h-3.5 w-3.5" }) : _jsx(ArrowDownRight, { className: "h-3.5 w-3.5" }), trend.pct >= 0 ? "+" : "", trend.pct.toFixed(1), "%"] })) : null] })] }));
}
