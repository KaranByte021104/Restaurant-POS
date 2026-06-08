import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";
import { Input } from "./Input";

export type MultiSelectOption = { id: string; label: string };

type Props = {
  options: MultiSelectOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  className?: string;
};

/** Searchable multi-select with tag chips (Sprint 14). */
export function MultiSelectSearch({
  options,
  selectedIds,
  onChange,
  placeholder = "Search…",
  className,
}: Props) {
  const [q, setQ] = useState("");
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    if (!qq) return options.filter((o) => !selectedSet.has(o.id)).slice(0, 40);
    return options.filter((o) => !selectedSet.has(o.id) && o.label.toLowerCase().includes(qq)).slice(0, 40);
  }, [options, q, selectedSet]);

  const add = (id: string) => {
    if (selectedSet.has(id)) return;
    onChange([...selectedIds, id]);
    setQ("");
  };

  const remove = (id: string) => {
    onChange(selectedIds.filter((x) => x !== id));
  };

  return (
    <div className={cn("space-y-2", className)}>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {filtered.length > 0 ? (
        <ul
          className="max-h-48 overflow-y-auto rounded-lg border border-border bg-card p-1"
          role="listbox"
        >
          {filtered.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body hover:bg-surface"
                onClick={() => add(o.id)}
              >
                <span
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-border bg-card"
                  aria-hidden
                />
                <span className="min-w-0 truncate">{o.label}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : q.trim() ? (
        <p className="text-label text-muted">No matches.</p>
      ) : null}

      {selectedIds.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selectedIds.map((id) => {
            const o = byId.get(id);
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-1 text-body text-primary"
              >
                <span className="max-w-[200px] truncate">{o?.label ?? id}</span>
                <button
                  type="button"
                  className="rounded p-0.5 text-muted hover:bg-border hover:text-primary"
                  aria-label={`Remove ${o?.label ?? id}`}
                  onClick={() => remove(id)}
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
