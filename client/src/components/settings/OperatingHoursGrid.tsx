import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

export type DayScheduleRow = {
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
};

const DAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function buildDefaultWeek(): DayScheduleRow[] {
  return DAY_LABELS.map((_, i) => ({
    day_of_week: i + 1,
    open_time: "09:00",
    close_time: "22:00",
    is_closed: false,
  }));
}

export function mergeHoursWithWeek(apiRows: DayScheduleRow[]): DayScheduleRow[] {
  const byDay = new Map(apiRows.map((r) => [r.day_of_week, r]));
  return buildDefaultWeek().map((d) => {
    const hit = byDay.get(d.day_of_week);
    return hit
      ? {
          day_of_week: hit.day_of_week,
          open_time: hit.open_time.length >= 5 ? hit.open_time.slice(0, 5) : hit.open_time,
          close_time: hit.close_time.length >= 5 ? hit.close_time.slice(0, 5) : hit.close_time,
          is_closed: hit.is_closed,
        }
      : d;
  });
}

type Props = {
  value: DayScheduleRow[];
  onChange: (next: DayScheduleRow[]) => void;
  onSave: () => void;
  saving?: boolean;
};

export function OperatingHoursGrid({ value, onChange, onSave, saving }: Props) {
  const updateRow = (day: number, patch: Partial<DayScheduleRow>) => {
    onChange(
      value.map((row) => (row.day_of_week === day ? { ...row, ...patch } : row)),
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {value.map((row) => (
          <div
            key={row.day_of_week}
            className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,0.75fr)_minmax(0,0.75fr)_auto] items-end gap-2 rounded-lg border border-border bg-surface/40 p-3"
          >
            <span className="pb-2 text-body font-medium text-primary">
              {DAY_LABELS[row.day_of_week - 1] ?? `Day ${row.day_of_week}`}
            </span>
            <Input
              label="Open"
              type="time"
              value={row.open_time}
              disabled={row.is_closed}
              onChange={(e) => updateRow(row.day_of_week, { open_time: e.target.value })}
            />
            <Input
              label="Close"
              type="time"
              value={row.close_time}
              disabled={row.is_closed}
              onChange={(e) => updateRow(row.day_of_week, { close_time: e.target.value })}
            />
            <label className="flex flex-col gap-1 pb-1">
              <span className="text-label uppercase tracking-wide text-muted">Closed</span>
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent"
                checked={row.is_closed}
                onChange={(e) => updateRow(row.day_of_week, { is_closed: e.target.checked })}
              />
            </label>
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <Button type="button" onClick={onSave} loading={saving}>
          Save hours
        </Button>
      </div>
    </div>
  );
}
