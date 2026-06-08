import { cn } from "../../lib/cn";

export type ToggleProps = {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
  "aria-label"?: string;
  id?: string;
};

export function Toggle({ checked, onChange, disabled, loading, "aria-label": ariaLabel, id }: ToggleProps) {
  const off = disabled || loading;
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={off}
      onClick={() => !off && onChange(!checked)}
      className={cn(
        "h-8 w-14 min-w-[3.5rem] shrink-0 rounded-full p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
        checked ? "border border-accent bg-accent shadow-inner" : "border border-border bg-surface",
        off ? "cursor-not-allowed opacity-50" : "cursor-pointer",
      )}
    >
      {/* Inner rail — thumb moves only inside padded area so it never touches the outer pill edge */}
      <span className="relative block h-full w-full min-h-[1.25rem]">
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 h-[1.125rem] w-[1.125rem] -translate-y-1/2 rounded-full bg-white shadow-sm transition-[left] duration-200 ease-out",
            checked ? "left-[calc(100%-1.125rem)]" : "left-0",
          )}
        />
      </span>
    </button>
  );
}
