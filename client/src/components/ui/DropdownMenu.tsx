import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";

export type DropdownMenuItem = {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
  /** Native tooltip (useful when the item is disabled). */
  title?: string;
};

type DropdownMenuProps = {
  trigger: ReactNode;
  items: DropdownMenuItem[];
  align?: "left" | "right";
  direction?: "auto" | "up" | "down";
  side?: "default" | "left";
};

export function DropdownMenu({ trigger, items, align = "right", direction = "auto", side = "default" }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const btn = triggerRef.current;
    if (!btn) return;
    const place = () => {
      const rect = btn.getBoundingClientRect();
      const menuWidth = Math.max(176, menuRef.current?.offsetWidth ?? 176);
      const menuHeight = Math.max(44, menuRef.current?.offsetHeight ?? items.length * 38 + 12);
      const margin = 8;
      const gap = 6;

      let left = 0;
      if (side === "left") {
        left = rect.left - menuWidth - gap;
      } else if (align === "right") {
        left = rect.right - menuWidth;
      } else {
        left = rect.left;
      }
      left = Math.min(Math.max(margin, left), window.innerWidth - menuWidth - margin);

      const belowY = rect.bottom + gap;
      const aboveY = rect.top - menuHeight - gap;
      let top = belowY;
      if (direction === "up") {
        top = aboveY;
      } else if (direction === "down") {
        top = belowY;
      } else {
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        top = spaceBelow >= menuHeight || spaceBelow >= spaceAbove ? belowY : aboveY;
      }
      top = Math.min(Math.max(margin, top), window.innerHeight - menuHeight - margin);

      setMenuStyle({ position: "fixed", top, left, zIndex: 320 });
    };

    place();
    const raf1 = window.requestAnimationFrame(place);
    const raf2 = window.requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, items.length, direction, side, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative inline-flex" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="inline-flex rounded-lg p-1 text-muted hover:bg-surface hover:text-primary"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="More actions"
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
        <ul
          ref={menuRef}
          role="menu"
          style={menuStyle}
          className={cn(
            "min-w-[11rem] rounded-xl border border-border/80 bg-card py-1.5 shadow-xl",
          )}
        >
          {items.map((it, i) => (
            <li key={i} role="none" className={cn(i > 0 && "border-t border-border/70")}>
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                title={it.title}
                className={cn(
                  "flex w-full items-center gap-2.5 px-3 py-2 text-left text-body transition-colors",
                  it.destructive ? "text-danger hover:bg-danger/10" : "text-primary hover:bg-surface/70",
                  it.disabled && "cursor-not-allowed opacity-50",
                )}
                onClick={() => {
                  if (it.disabled) return;
                  it.onClick();
                  setOpen(false);
                }}
              >
                {it.icon ? <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-muted">{it.icon}</span> : null}
                {it.label}
              </button>
            </li>
          ))}
        </ul>
          ,
          document.body,
        )
        : null}
    </div>
  );
}
