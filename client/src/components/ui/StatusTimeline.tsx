import { cn } from "../../lib/cn";

type Step = {
  label: string;
  completed: boolean;
  current?: boolean;
  danger?: boolean;
};

export function StatusTimeline({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex items-start gap-3">
          <span
            className={cn(
              "relative mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
              s.danger
                ? "border-danger bg-danger/15"
                : s.completed
                  ? "border-accent bg-accent"
                  : s.current
                    ? "border-accent bg-accent/20"
                    : "border-border bg-card",
            )}
          />
          {i < steps.length - 1 ? <span className="absolute left-[7px] top-5 h-5 w-px bg-border" aria-hidden /> : null}
          <span
            className={cn(
              "text-body",
              s.danger ? "text-danger" : s.current ? "font-medium text-primary" : "text-muted",
            )}
          >
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
