import type { HTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/cn";

type Variant = "success" | "warning" | "danger" | "neutral";

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: Variant;
  className?: string;
  /** Renders before label text (e.g. status icons). */
  icon?: LucideIcon;
  iconClassName?: string;
};

const map: Record<Variant, string> = {
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  danger: "bg-danger/15 text-danger",
  neutral: "bg-surface text-muted border border-border",
};

export function Badge({ variant = "neutral", className, icon: Icon, iconClassName, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-label font-medium", map[variant], className)}
      {...rest}
    >
      {Icon ? <Icon className={cn("h-3.5 w-3.5 shrink-0", iconClassName)} strokeWidth={1.75} aria-hidden /> : null}
      {Icon && children ? <span className="ml-1 min-w-0">{children}</span> : children}
    </span>
  );
}
