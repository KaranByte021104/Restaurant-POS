import type { HTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type CardProps = HTMLAttributes<HTMLDivElement> & { className?: string };

export function Card({ className, ...rest }: CardProps) {
  return (
    <div
      className={cn("rounded-xl border border-border bg-card p-6 shadow-soft", className)}
      {...rest}
    />
  );
}
