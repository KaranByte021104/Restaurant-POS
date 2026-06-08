import { forwardRef, type SelectHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  error?: string;
  className?: string;
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, className, id, children, ...rest },
  ref,
) {
  const sid = id ?? rest.name;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {label ? (
        <label htmlFor={sid} className="text-label uppercase tracking-wide text-muted">
          {label}
        </label>
      ) : null}
      <select
        ref={ref}
        id={sid}
        className={cn(
          "h-9 w-full rounded-lg border bg-card px-3 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent",
          error ? "border-danger" : "border-border",
        )}
        {...rest}
      >
        {children}
      </select>
      {error ? <p className="text-label text-danger">{error}</p> : null}
    </div>
  );
});
