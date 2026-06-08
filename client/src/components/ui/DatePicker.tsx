import { useEffect, useId, useRef, useState } from "react";
import { addMonths, format, startOfMonth } from "date-fns";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "./Button";
import { CalendarMonth } from "./Calendar";

type DatePickerProps = {
  value: Date | null;
  onChange: (next: Date | null) => void;
  className?: string;
  placeholder?: string;
};

export function DatePicker({ value, onChange, className, placeholder = "Pick date" }: DatePickerProps) {
  const popId = useId();
  const [open, setOpen] = useState(false);
  const [monthAnchor, setMonthAnchor] = useState(() => startOfMonth(value ?? new Date()));
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value) setMonthAnchor(startOfMonth(value));
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const label = value ? format(value, "MMM d, yyyy") : placeholder;

  const onPickDay = (d: Date) => {
    onChange(d);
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
        <CalendarIcon className="h-4 w-4" strokeWidth={1.75} />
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
              onClick={() => setMonthAnchor((m) => addMonths(m, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
              Clear
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Next month"
              onClick={() => setMonthAnchor((m) => addMonths(m, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <CalendarMonth
            monthAnchor={monthAnchor}
            selectedStart={value}
            selectedEnd={null}
            onPick={onPickDay}
          />
        </div>
      ) : null}
    </div>
  );
}
