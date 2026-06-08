import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  max as dateMax,
  min as dateMin,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { cn } from "../../lib/cn";

export type CalendarMonthProps = {
  monthAnchor: Date;
  selectedStart: Date | null;
  selectedEnd: Date | null;
  onPick: (d: Date) => void;
};

/** One month grid — shared by `DateRangePicker` and `DatePicker`. */
export function CalendarMonth({ monthAnchor, selectedStart, selectedEnd, onPick }: CalendarMonthProps) {
  const start = startOfWeek(startOfMonth(monthAnchor), { weekStartsOn: 0 });
  const end = endOfWeek(endOfMonth(monthAnchor), { weekStartsOn: 0 });
  const days = eachDayOfInterval({ start, end });
  const weekLabels = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  const inRange = (d: Date) => {
    if (!selectedStart || !selectedEnd) return false;
    const a = startOfDay(dateMin([selectedStart, selectedEnd]));
    const b = startOfDay(dateMax([selectedStart, selectedEnd]));
    const x = startOfDay(d);
    return (isAfter(x, a) || isSameDay(x, a)) && (isBefore(x, b) || isSameDay(x, b));
  };

  return (
    <div className="w-[min(100%,280px)]">
      <p className="mb-2 text-center text-body font-semibold text-primary">{format(monthAnchor, "MMMM yyyy")}</p>
      <div className="grid grid-cols-7 gap-0.5 text-center text-label text-muted">
        {weekLabels.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((d) => {
          const outside = !isSameMonth(d, monthAnchor);
          const startSel = selectedStart && isSameDay(d, selectedStart);
          const endSel = selectedEnd && isSameDay(d, selectedEnd);
          const mid = inRange(d) && !startSel && !endSel;
          return (
            <button
              key={d.toISOString()}
              type="button"
              disabled={outside}
              onClick={() => onPick(d)}
              className={cn(
                "relative flex h-8 items-center justify-center rounded-md text-body transition-colors",
                outside && "text-muted/40",
                !outside && "text-primary hover:bg-accent/15",
                mid && "bg-accent/10",
                (startSel || endSel) && "bg-accent font-semibold text-white hover:bg-accent",
              )}
            >
              {format(d, "d")}
            </button>
          );
        })}
      </div>
    </div>
  );
}
