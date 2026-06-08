import type { ChangeEvent } from "react";
import { cn } from "../../lib/cn";

type FileFieldProps = {
  label: string;
  hint?: string;
  error?: string;
  accept?: string;
  className?: string;
  onFile: (file: File | null) => void;
};

export function FileField({ label, hint, error, accept = "image/*", className, onFile }: FileFieldProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="text-label uppercase tracking-wide text-muted">{label}</span>
      <input
        type="file"
        accept={accept}
        className="text-body text-primary file:mr-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1"
        onChange={(e: ChangeEvent<HTMLInputElement>) => onFile(e.target.files?.[0] ?? null)}
      />
      {hint ? <p className="text-label text-muted">{hint}</p> : null}
      {error ? <p className="text-label text-danger">{error}</p> : null}
    </div>
  );
}
