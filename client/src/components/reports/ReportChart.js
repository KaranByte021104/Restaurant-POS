import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, ComposedChart, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, } from "recharts";
import { formatCurrency } from "../../lib/format";
const tooltipStyle = {
    backgroundColor: "hsl(var(--card) / 1)",
    border: "1px solid hsl(var(--border) / 1)",
    borderRadius: "var(--radius-xl)",
    color: "hsl(var(--text-primary) / 1)",
    fontSize: 12,
};
const axisTick = { fill: "hsl(var(--text-muted) / 1)", fontSize: 11 };
const gridStroke = "hsl(var(--border) / 0.35)";
function moneyTick(v) {
    if (v >= 100000)
        return `₹${(v / 100000).toFixed(1)}L`;
    if (v >= 1000)
        return `₹${(v / 1000).toFixed(0)}k`;
    return formatCurrency(v);
}
export function ReportChart(props) {
    const h = 280;
    if (props.type === "line") {
        return (_jsx(ResponsiveContainer, { width: "100%", height: h, children: _jsxs(LineChart, { data: props.data, margin: { top: 8, right: 8, left: 0, bottom: 0 }, children: [_jsx(CartesianGrid, { strokeDasharray: "3 3", vertical: false, stroke: gridStroke }), _jsx(XAxis, { dataKey: props.xKey, tick: axisTick }), _jsx(YAxis, { tick: axisTick, tickFormatter: props.yTickMoney ? moneyTick : undefined, width: 56 }), _jsx(Tooltip, { contentStyle: tooltipStyle, formatter: (v) => (props.yTickMoney ? formatCurrency(Number(v)) : v) }), _jsx(Legend, { wrapperStyle: { fontSize: 11, color: "hsl(var(--text-muted))" } }), props.lines.map((l) => (_jsx(Line, { type: "monotone", dataKey: l.dataKey, name: l.name ?? l.dataKey, stroke: l.stroke, strokeWidth: 2, dot: props.highlightDot ?
                            (dotProps) => {
                                const row = dotProps.payload ?? {};
                                const danger = props.highlightDot(row);
                                const r = 4;
                                return (_jsx("circle", { cx: dotProps.cx, cy: dotProps.cy, r: r, fill: danger ? "hsl(var(--danger))" : l.stroke, stroke: danger ? "hsl(var(--danger))" : l.stroke }));
                            }
                            : false }, l.dataKey)))] }) }));
    }
    if (props.type === "bar") {
        return (_jsx(ResponsiveContainer, { width: "100%", height: h, children: _jsxs(BarChart, { data: props.data, margin: { top: 8, right: 8, left: 0, bottom: 0 }, children: [_jsx(CartesianGrid, { strokeDasharray: "3 3", vertical: false, stroke: gridStroke }), _jsx(XAxis, { dataKey: props.xKey, tick: axisTick }), _jsx(YAxis, { tick: axisTick, tickFormatter: props.yTickMoney ? moneyTick : undefined, width: 56 }), _jsx(Tooltip, { contentStyle: tooltipStyle, formatter: (v) => (props.yTickMoney ? formatCurrency(Number(v)) : v) }), !props.hideLegend ? (_jsx(Legend, { wrapperStyle: { fontSize: 11, color: "hsl(var(--text-muted))" } })) : null, props.bars.map((b) => (_jsx(Bar, { dataKey: b.dataKey, name: b.name ?? b.dataKey, fill: b.fill, radius: [4, 4, 0, 0] }, b.dataKey)))] }) }));
    }
    if (props.type === "barHorizontal") {
        return (_jsx(ResponsiveContainer, { width: "100%", height: Math.max(h, props.data.length * 36), children: _jsxs(BarChart, { layout: "vertical", data: props.data, margin: { top: 8, right: 24, left: 8, bottom: 0 }, children: [_jsx(CartesianGrid, { strokeDasharray: "3 3", horizontal: false, stroke: gridStroke }), _jsx(XAxis, { type: "number", tick: axisTick, tickFormatter: props.xTickMoney ? moneyTick : undefined }), _jsx(YAxis, { type: "category", dataKey: props.yKey, width: 140, tick: axisTick }), _jsx(Tooltip, { contentStyle: tooltipStyle, formatter: (v) => (props.xTickMoney ? formatCurrency(Number(v)) : v) }), _jsx(Bar, { dataKey: props.xKey, fill: props.fill, radius: [0, 4, 4, 0], children: props.getBarFill ?
                            props.data.map((row, i) => _jsx(Cell, { fill: props.getBarFill(row) }, i))
                            : null })] }) }));
    }
    if (props.type === "dualAxisBar") {
        return (_jsx(ResponsiveContainer, { width: "100%", height: h, children: _jsxs(ComposedChart, { data: props.data, margin: { top: 8, right: 8, left: 0, bottom: 0 }, children: [_jsx(CartesianGrid, { strokeDasharray: "3 3", vertical: false, stroke: gridStroke }), _jsx(XAxis, { dataKey: props.xKey, tick: axisTick }), _jsx(YAxis, { yAxisId: "left", tick: axisTick, tickFormatter: props.leftMoney ? moneyTick : undefined, width: 56 }), _jsx(YAxis, { yAxisId: "right", orientation: "right", tick: axisTick, tickFormatter: props.rightMoney ? moneyTick : undefined, width: 56 }), _jsx(Tooltip, { contentStyle: tooltipStyle, formatter: (v, name) => {
                            const isMoney = name === props.left.name ?
                                props.leftMoney
                                : name === props.right.name ?
                                    props.rightMoney
                                    : false;
                            return isMoney ? formatCurrency(Number(v)) : v;
                        } }), _jsx(Legend, { wrapperStyle: { fontSize: 11, color: "hsl(var(--text-muted))" } }), _jsx(Bar, { yAxisId: "left", dataKey: props.left.dataKey, name: props.left.name, fill: props.left.fill, radius: [4, 4, 0, 0] }), _jsx(Bar, { yAxisId: "right", dataKey: props.right.dataKey, name: props.right.name, fill: props.right.fill, radius: [4, 4, 0, 0] })] }) }));
    }
    if (props.type === "stackedBar") {
        return (_jsx(ResponsiveContainer, { width: "100%", height: h, children: _jsxs(BarChart, { data: props.data, margin: { top: 8, right: 8, left: 0, bottom: 0 }, children: [_jsx(CartesianGrid, { strokeDasharray: "3 3", vertical: false, stroke: gridStroke }), _jsx(XAxis, { dataKey: props.xKey, tick: axisTick }), _jsx(YAxis, { tick: axisTick, tickFormatter: props.yTickMoney ? moneyTick : undefined, width: 56 }), _jsx(Tooltip, { contentStyle: tooltipStyle, formatter: (v) => (props.yTickMoney ? formatCurrency(Number(v)) : v) }), _jsx(Legend, { wrapperStyle: { fontSize: 11, color: "hsl(var(--text-muted))" } }), props.stackKeys.map((s) => (_jsx(Bar, { dataKey: s.key, name: s.name, stackId: "stack", fill: s.fill }, s.key)))] }) }));
    }
    const legendRight = props.legendPosition === "right";
    const pie = (_jsxs(PieChart, { children: [_jsx(Tooltip, { contentStyle: tooltipStyle, formatter: (v) => formatCurrency(Number(v)) }), !legendRight ? (_jsx(Legend, { wrapperStyle: { fontSize: 11, color: "hsl(var(--text-muted))" } })) : null, _jsx(Pie, { data: props.data, dataKey: "value", nameKey: "name", cx: "50%", cy: "50%", outerRadius: 100, label: !legendRight, children: props.data.map((_, i) => (_jsx(Cell, { fill: props.colors[i % props.colors.length] ?? "hsl(var(--accent))" }, i))) })] }));
    if (legendRight) {
        return (_jsxs("div", { className: "flex flex-col gap-4 sm:flex-row sm:items-center", children: [_jsx("div", { className: "mx-auto h-64 w-full max-w-[280px] shrink-0 sm:mx-0", children: _jsx(ResponsiveContainer, { width: "100%", height: "100%", children: pie }) }), _jsx("ul", { className: "min-w-0 flex-1 space-y-2 text-body", children: props.data.map((d, i) => (_jsxs("li", { className: "flex items-center justify-between gap-3 border-b border-border/60 pb-2 last:border-0", children: [_jsxs("span", { className: "flex min-w-0 items-center gap-2", children: [_jsx("span", { className: "h-2.5 w-2.5 shrink-0 rounded-full", style: { backgroundColor: props.colors[i % props.colors.length] }, "aria-hidden": true }), _jsx("span", { className: "truncate text-primary", children: d.name })] }), _jsx("span", { className: "shrink-0 tabular-nums font-medium text-primary", children: formatCurrency(d.value) })] }, d.name))) })] }));
    }
    return (_jsx(ResponsiveContainer, { width: "100%", height: h, children: pie }));
}
/** Design-system aligned colours for series (CSS variables). */
export const reportChartPalette = {
    accent: "hsl(var(--accent))",
    success: "hsl(var(--success))",
    warning: "hsl(var(--warning))",
    danger: "hsl(var(--danger))",
    muted: "hsl(var(--text-muted))",
    border: "hsl(var(--border))",
};
