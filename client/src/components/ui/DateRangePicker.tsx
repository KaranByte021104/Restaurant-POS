import { useEffect, useId, useRef, useState } from "react";
import { addMonths, format, isBefore, startOfDay, startOfMonth } from "date-fns";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "./Button";
import { CalendarMonth } from "./Calendar";

export type DateRangeValue = { from: Date | null; to: Date | null };

type DateRangePickerProps = {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  className?: string;
};

export function DateRangePicker({ value, onChange, className }: DateRangePickerProps) {
  const popId = useId();
  const [open, setOpen] = useState(false);
  const [leftMonth, setLeftMonth] = useState(() => startOfMonth(value.from ?? new Date()));
  const [draftFrom, setDraftFrom] = useState<Date | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value.from) setLeftMonth(startOfMonth(value.from));
  }, [value.from]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const label =
    value.from && value.to
      ? `${format(value.from, "MMM d, yyyy")} – ${format(value.to, "MMM d, yyyy")}`
      : value.from
        ? `${format(value.from, "MMM d, yyyy")} – …`
        : "Date range";

  const onPickDay = (d: Date) => {
    const day = startOfDay(d);
    if (!draftFrom) {
      setDraftFrom(day);
      return;
    }
    const from = isBefore(day, draftFrom) ? day : draftFrom;
    const to = isBefore(day, draftFrom) ? draftFrom : day;
    onChange({ from, to });
    setDraftFrom(null);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className={cn("relative inline-block", className)}>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="gap-2"
        aria-expanded={open}
        aria-controls={popId}
        onClick={() => setOpen((o) => !o)}
      >
        <CalendarRange className="h-4 w-4" strokeWidth={1.75} />
        {label}
      </Button>
      {open ? (
        <div
          id={popId}
          className="absolute left-0 top-full z-[200] mt-2 rounded-xl border border-border bg-card p-4 shadow-lg"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Previous month"
              onClick={() => setLeftMonth((m) => addMonths(m, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraftFrom(null);
                onChange({ from: null, to: null });
              }}
            >
              Clear
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Next month"
              onClick={() => setLeftMonth((m) => addMonths(m, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <CalendarMonth
            monthAnchor={leftMonth}
            selectedStart={draftFrom ?? value.from}
            selectedEnd={draftFrom ? draftFrom : value.to}
            onPick={onPickDay}
          />
          <p className="mt-3 text-label text-muted">Select start date, then end date.</p>
        </div>
      ) : null}
    </div>
  );
}
