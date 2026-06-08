import type { CSSProperties, ReactElement } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  ComposedChart,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { formatCurrency } from "../../lib/format";

const tooltipStyle: CSSProperties = {
  backgroundColor: "hsl(var(--card) / 1)",
  border: "1px solid hsl(var(--border) / 1)",
  borderRadius: "var(--radius-xl)",
  color: "hsl(var(--text-primary) / 1)",
  fontSize: 12,
};

const axisTick = { fill: "hsl(var(--text-muted) / 1)", fontSize: 11 };
const gridStroke = "hsl(var(--border) / 0.35)";

type LineSpec = {
  type: "line";
  data: Record<string, unknown>[];
  xKey: string;
  lines: { dataKey: string; name?: string; stroke: string }[];
  yTickMoney?: boolean;
  /** When true, that row’s dot uses `--danger` (e.g. waste spikes). */
  highlightDot?: (row: Record<string, unknown>) => boolean;
};

type BarSpec = {
  type: "bar";
  data: Record<string, unknown>[];
  xKey: string;
  bars: { dataKey: string; name?: string; fill: string }[];
  yTickMoney?: boolean;
  /** When true, omit the Recharts legend (Sprint 16 dashboard). */
  hideLegend?: boolean;
};

type BarHorizontalSpec = {
  type: "barHorizontal";
  data: Record<string, unknown>[];
  yKey: string;
  xKey: string;
  fill: string;
  xTickMoney?: boolean;
  /** Per-bar fill (e.g. margin / waste styling). Falls back to `fill`. */
  getBarFill?: (row: Record<string, unknown>) => string;
};

type StackedBarSpec = {
  type: "stackedBar";
  data: Record<string, unknown>[];
  xKey: string;
  stackKeys: { key: string; name: string; fill: string }[];
  yTickMoney?: boolean;
};

type PieSpec = {
  type: "pie";
  data: { name: string; value: number }[];
  colors: string[];
  /** Legend as a list to the right of the pie (category + amount). */
  legendPosition?: "bottom" | "right";
};

type DualAxisBarSpec = {
  type: "dualAxisBar";
  data: Record<string, unknown>[];
  xKey: string;
  left: { dataKey: string; name: string; fill: string };
  right: { dataKey: string; name: string; fill: string };
  leftMoney?: boolean;
  rightMoney?: boolean;
};

export type ReportChartProps =
  | LineSpec
  | BarSpec
  | BarHorizontalSpec
  | StackedBarSpec
  | PieSpec
  | DualAxisBarSpec;

function moneyTick(v: number) {
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(0)}k`;
  return formatCurrency(v);
}

export function ReportChart(props: ReportChartProps): ReactElement {
  const h = 280;
  if (props.type === "line") {
    return (
      <ResponsiveContainer width="100%" height={h}>
        <LineChart data={props.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
          <XAxis dataKey={props.xKey} tick={axisTick} />
          <YAxis tick={axisTick} tickFormatter={props.yTickMoney ? moneyTick : undefined} width={56} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => (props.yTickMoney ? formatCurrency(Number(v)) : v)} />
          <Legend wrapperStyle={{ fontSize: 11, color: "hsl(var(--text-muted))" }} />
          {props.lines.map((l) => (
            <Line
              key={l.dataKey}
              type="monotone"
              dataKey={l.dataKey}
              name={l.name ?? l.dataKey}
              stroke={l.stroke}
              strokeWidth={2}
              dot={
                props.highlightDot ?
                  (dotProps: { cx?: number; cy?: number; payload?: Record<string, unknown> }) => {
                    const row = dotProps.payload ?? {};
                    const danger = props.highlightDot!(row);
                    const r = 4;
                    return (
                      <circle
                        cx={dotProps.cx}
                        cy={dotProps.cy}
                        r={r}
                        fill={danger ? "hsl(var(--danger))" : l.stroke}
                        stroke={danger ? "hsl(var(--danger))" : l.stroke}
                      />
                    );
                  }
                : false
              }
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    );
  }
  if (props.type === "bar") {
    return (
      <ResponsiveContainer width="100%" height={h}>
        <BarChart data={props.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
          <XAxis dataKey={props.xKey} tick={axisTick} />
          <YAxis tick={axisTick} tickFormatter={props.yTickMoney ? moneyTick : undefined} width={56} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => (props.yTickMoney ? formatCurrency(Number(v)) : v)} />
          {!props.hideLegend ? (
            <Legend wrapperStyle={{ fontSize: 11, color: "hsl(var(--text-muted))" }} />
          ) : null}
          {props.bars.map((b) => (
            <Bar key={b.dataKey} dataKey={b.dataKey} name={b.name ?? b.dataKey} fill={b.fill} radius={[4, 4, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    );
  }
  if (props.type === "barHorizontal") {
    return (
      <ResponsiveContainer width="100%" height={Math.max(h, props.data.length * 36)}>
        <BarChart layout="vertical" data={props.data} margin={{ top: 8, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridStroke} />
          <XAxis type="number" tick={axisTick} tickFormatter={props.xTickMoney ? moneyTick : undefined} />
          <YAxis type="category" dataKey={props.yKey} width={140} tick={axisTick} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => (props.xTickMoney ? formatCurrency(Number(v)) : v)} />
          <Bar dataKey={props.xKey} fill={props.fill} radius={[0, 4, 4, 0]}>
            {props.getBarFill ?
              props.data.map((row, i) => <Cell key={i} fill={props.getBarFill!(row)} />)
            : null}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }
  if (props.type === "dualAxisBar") {
    return (
      <ResponsiveContainer width="100%" height={h}>
        <ComposedChart data={props.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
          <XAxis dataKey={props.xKey} tick={axisTick} />
          <YAxis
            yAxisId="left"
            tick={axisTick}
            tickFormatter={props.leftMoney ? moneyTick : undefined}
            width={56}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={axisTick}
            tickFormatter={props.rightMoney ? moneyTick : undefined}
            width={56}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number, name: string) => {
              const isMoney =
                name === props.left.name ?
                  props.leftMoney
                : name === props.right.name ?
                  props.rightMoney
                : false;
              return isMoney ? formatCurrency(Number(v)) : v;
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11, color: "hsl(var(--text-muted))" }} />
          <Bar
            yAxisId="left"
            dataKey={props.left.dataKey}
            name={props.left.name}
            fill={props.left.fill}
            radius={[4, 4, 0, 0]}
          />
          <Bar
            yAxisId="right"
            dataKey={props.right.dataKey}
            name={props.right.name}
            fill={props.right.fill}
            radius={[4, 4, 0, 0]}
          />
        </ComposedChart>
      </ResponsiveContainer>
    );
  }
  if (props.type === "stackedBar") {
    return (
      <ResponsiveContainer width="100%" height={h}>
        <BarChart data={props.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
          <XAxis dataKey={props.xKey} tick={axisTick} />
          <YAxis tick={axisTick} tickFormatter={props.yTickMoney ? moneyTick : undefined} width={56} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => (props.yTickMoney ? formatCurrency(Number(v)) : v)} />
          <Legend wrapperStyle={{ fontSize: 11, color: "hsl(var(--text-muted))" }} />
          {props.stackKeys.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="stack" fill={s.fill} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    );
  }
  const legendRight = props.legendPosition === "right";
  const pie = (
    <PieChart>
      <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatCurrency(Number(v))} />
      {!legendRight ? (
        <Legend wrapperStyle={{ fontSize: 11, color: "hsl(var(--text-muted))" }} />
      ) : null}
      <Pie data={props.data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label={!legendRight}>
        {props.data.map((_, i) => (
          <Cell key={i} fill={props.colors[i % props.colors.length] ?? "hsl(var(--accent))"} />
        ))}
      </Pie>
    </PieChart>
  );

  if (legendRight) {
    return (
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="mx-auto h-64 w-full max-w-[280px] shrink-0 sm:mx-0">
          <ResponsiveContainer width="100%" height="100%">{pie}</ResponsiveContainer>
        </div>
        <ul className="min-w-0 flex-1 space-y-2 text-body">
          {props.data.map((d, i) => (
            <li key={d.name} className="flex items-center justify-between gap-3 border-b border-border/60 pb-2 last:border-0">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: props.colors[i % props.colors.length] }}
                  aria-hidden
                />
                <span className="truncate text-primary">{d.name}</span>
              </span>
              <span className="shrink-0 tabular-nums font-medium text-primary">{formatCurrency(d.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={h}>
      {pie}
    </ResponsiveContainer>
  );
}

/** Design-system aligned colours for series (CSS variables). */
export const reportChartPalette = {
  accent: "hsl(var(--accent))",
  success: "hsl(var(--success))",
  warning: "hsl(var(--warning))",
  danger: "hsl(var(--danger))",
  muted: "hsl(var(--text-muted))",
  border: "hsl(var(--border))",
} as const;
