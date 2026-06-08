import { useMemo } from "react";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = ["00", "15", "30", "45"];

type Props = {
  value: string;
  onChange: (hhmm: string) => void;
  className?: string;
};

/** Hour + minute dropdowns (15-min steps). Sprint 14. */
export function TimePicker({ value, onChange, className }: Props) {
  const [h, m] = useMemo(() => {
    if (!value || !/^\d{1,2}:\d{2}$/.test(value)) return ["09", "00"];
    const [hh, mm] = value.split(":");
    const hour = hh!.padStart(2, "0");
    const minute = MINUTES.includes(mm!) ? mm! : "00";
    return [hour, minute];
  }, [value]);

  const setPart = (nextH: string, nextM: string) => {
    onChange(`${nextH}:${nextM}`);
  };

  return (
    <div className={className ? className : "flex flex-wrap items-end gap-2"}>
      <label className="block">
        <span className="mb-1 block text-label text-muted">Hour</span>
        <select
          className="rounded-lg border border-border bg-card px-3 py-2 text-body text-primary"
          value={h}
          onChange={(e) => setPart(e.target.value, m)}
        >
          {HOURS.map((hour) => (
            <option key={hour} value={hour}>
              {hour}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-label text-muted">Minute</span>
        <select
          className="rounded-lg border border-border bg-card px-3 py-2 text-body text-primary"
          value={m}
          onChange={(e) => setPart(h, e.target.value)}
        >
          {MINUTES.map((min) => (
            <option key={min} value={min}>
              {min}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
