import { createContext, useContext, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/cn";

type TableCtx = { columnTemplate: string };

const ctx = createContext<TableCtx | null>(null);

function useTableCtx() {
  const v = useContext(ctx);
  if (!v) throw new Error("Table components must be used inside Table");
  return v;
}

export type TableProps = {
  columnTemplate: string;
  children: ReactNode;
  className?: string;
};

export function Table({ columnTemplate, children, className }: TableProps) {
  return (
    <ctx.Provider value={{ columnTemplate }}>
      <div
        role="table"
        className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}
      >
        {children}
      </div>
    </ctx.Provider>
  );
}

export type TableRowProps = {
  children: ReactNode;
  header?: boolean;
  className?: string;
  onClick?: () => void;
};

export function TableRow({ children, header, className, onClick }: TableRowProps) {
  const { columnTemplate } = useTableCtx();
  return (
    <div
      role="row"
      className={cn(
        "grid border-b border-border last:border-b-0",
        header ? "bg-surface/80 text-label font-semibold uppercase tracking-wide text-muted" : "bg-card",
        onClick && !header ? "cursor-pointer hover:bg-surface/60" : null,
        className,
      )}
      style={{ gridTemplateColumns: columnTemplate }}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      tabIndex={onClick && !header ? 0 : undefined}
    >
      {children}
    </div>
  );
}

export type TableCellProps = {
  children?: ReactNode;
  className?: string;
  /** Span across N columns when the table uses CSS grid (e.g. summary rows). */
  colSpan?: number;
} & Pick<HTMLAttributes<HTMLDivElement>, "onClick" | "title" | "role" | "style">;

export function TableCell({ children, className, colSpan, onClick, title, role, style }: TableCellProps) {
  return (
    <div
      className={cn("px-3 py-2.5 text-body text-primary", className)}
      onClick={onClick}
      title={title}
      role={role}
      style={{
        ...(colSpan != null && colSpan > 1 ? { gridColumn: `span ${colSpan}` } : {}),
        ...style,
      }}
    >
      {children}
    </div>
  );
}
