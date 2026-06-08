import { useMemo } from "react";
import { cn } from "../../lib/cn";

export type TimeSlotRow = {
  time: string;
  availableTables: Array<{ tableId: string; tableName: string; capacity: number }>;
};

type Props = {
  slots: TimeSlotRow[];
  selectedTime: string | null;
  onSelect: (time: string) => void;
};

function hourLabel(time: string): string {
  const h = Number(time.slice(0, 2));
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${ampm}`;
}

export function TimeSlotGrid({ slots, selectedTime, onSelect }: Props) {
  const grouped = useMemo(() => {
    const map = new Map<string, TimeSlotRow[]>();
    for (const s of slots) {
      const key = s.time.slice(0, 2);
      const arr = map.get(key) ?? [];
      arr.push(s);
      map.set(key, arr);
    }
    return [...map.entries()];
  }, [slots]);

  return (
    <div className="max-h-64 space-y-3 overflow-auto rounded-lg border border-border bg-surface/30 p-3">
      {grouped.map(([hour, rows]) => (
        <div key={hour}>
          <p className="mb-2 text-label font-medium text-muted">{hourLabel(`${hour}:00`)}</p>
          <div className="flex flex-wrap gap-2">
            {rows.map((slot) => {
              const availableCount = slot.availableTables.length;
              const selected = selectedTime === slot.time;
              return (
                <button
                  key={slot.time}
                  type="button"
                  disabled={availableCount === 0}
                  onClick={() => onSelect(slot.time)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-label transition-colors",
                    selected
                      ? "border-accent bg-accent text-white"
                      : availableCount > 0
                        ? "border-border bg-card text-primary hover:bg-surface"
                        : "cursor-not-allowed border-border bg-surface text-muted/60",
                  )}
                  title={availableCount > 0 ? `${availableCount} tables available` : "No table available"}
                >
                  {slot.time} · {availableCount}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {slots.length === 0 ? <p className="text-body text-muted">No slots available for the selected date.</p> : null}
    </div>
  );
}
