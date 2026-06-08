import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  hint?: string;
  className?: string;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, className, id, ...rest },
  ref,
) {
  const inputId = id ?? rest.name;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {label ? (
        <label htmlFor={inputId} className="text-label uppercase tracking-wide text-muted">
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          "h-9 w-full rounded-lg border bg-card px-3 text-body text-primary shadow-none outline-none transition-shadow placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent",
          error ? "border-danger" : "border-border",
        )}
        {...rest}
      />
      {hint && !error ? <p className="text-label text-muted">{hint}</p> : null}
      {error ? <p className="text-label text-danger">{error}</p> : null}
    </div>
  );
});
