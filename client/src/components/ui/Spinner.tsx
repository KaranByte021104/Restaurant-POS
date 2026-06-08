import { cn } from "../../lib/cn";

type SpinnerProps = {
  className?: string;
  size?: "sm" | "md";
};

export function Spinner({ className, size = "sm" }: SpinnerProps) {
  return (
    <span
      className={cn(
        "inline-block animate-spin rounded-full border-2 border-border border-t-accent",
        size === "sm" ? "h-4 w-4" : "h-5 w-5",
        className,
      )}
      aria-hidden
    />
  );
}
