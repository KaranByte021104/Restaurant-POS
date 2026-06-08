import type { ReactNode } from "react";
import { DateRangePicker, type DateRangeValue } from "../ui/DateRangePicker";
import { Button } from "../ui/Button";

export type ReportLayoutProps = {
  title: string;
  description?: string;
  dateRange: DateRangeValue;
  onDateRangeChange: (next: DateRangeValue) => void;
  onExport: () => void | Promise<void>;
  isExporting?: boolean;
  /** Optional row below title (e.g. shift filters). */
  extraControls?: ReactNode;
  children: ReactNode;
};

export function ReportLayout({
  title,
  description,
  dateRange,
  onDateRangeChange,
  onExport,
  isExporting,
  extraControls,
  children,
}: ReportLayoutProps) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-title font-semibold text-primary">{title}</h1>
          {description ? <p className="mt-1 max-w-xl text-body text-muted">{description}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <DateRangePicker value={dateRange} onChange={onDateRangeChange} />
          <Button type="button" variant="secondary" size="sm" loading={isExporting} onClick={() => void onExport()}>
            Export CSV
          </Button>
        </div>
      </div>
      {extraControls ? <div className="-mt-2 flex flex-wrap gap-3">{extraControls}</div> : null}
      {children}
    </div>
  );
}
