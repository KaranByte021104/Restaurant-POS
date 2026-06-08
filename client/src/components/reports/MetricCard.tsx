import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card } from "../ui/Card";
import { cn } from "../../lib/cn";

export type MetricTrend = { pct: number };

type MetricCardProps = {
  label: string;
  value: string;
  trend?: MetricTrend | null;
  /** Optional class for the main value (e.g. margin colour coding). */
  valueClassName?: string;
};

export function MetricCard({ label, value, trend, valueClassName }: MetricCardProps) {
  const up = trend != null && trend.pct >= 0;
  return (
    <Card className="p-4 shadow-soft">
      <p className="text-label uppercase tracking-wide text-muted">{label}</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
        <p className={cn("text-heading font-semibold tabular-nums text-primary", valueClassName)}>{value}</p>
        {trend != null ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-label tabular-nums",
              up ? "text-success" : "text-danger",
            )}
          >
            {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {trend.pct >= 0 ? "+" : ""}
            {trend.pct.toFixed(1)}%
          </span>
        ) : null}
      </div>
    </Card>
  );
}
