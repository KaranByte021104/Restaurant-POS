import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "./Button";

export type SlideOverProps = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
  /** Optional stacking override for nested panels. */
  zIndex?: number;
};

export function SlideOver({ isOpen, onClose, title, children, className, zIndex = 280 }: SlideOverProps) {
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  return createPortal(
    <div
      className={cn(
        "pointer-events-none fixed inset-0 flex justify-end",
        isOpen ? "pointer-events-auto" : "",
      )}
      style={{ zIndex }}
      aria-hidden={!isOpen}
    >
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity duration-200",
          isOpen ? "opacity-100" : "opacity-0",
        )}
        onClick={isOpen ? onClose : undefined}
      />
      <aside
        className={cn(
          "relative flex h-full w-full max-w-3xl flex-col border-l border-border bg-card shadow-xl transition-transform duration-300 ease-out",
          isOpen ? "translate-x-0" : "translate-x-full",
          className,
        )}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-heading font-semibold text-primary">{title}</h2>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close panel">
            <X className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
