import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";

export type ModalProps = {
  open: boolean;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** When false, backdrop clicks do nothing (blocking modal). */
  dismissible?: boolean;
  onClose?: () => void;
  className?: string;
  /** Optional stacking override for nested overlays. */
  zIndex?: number;
};

export function Modal({
  open,
  title,
  children,
  footer,
  dismissible = true,
  onClose,
  className,
  zIndex = 320,
}: ModalProps) {
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex }}>
      <button
        type="button"
        className="absolute inset-0 bg-black/45"
        aria-label={dismissible ? "Close dialog" : undefined}
        onClick={() => {
          if (dismissible) onClose?.();
        }}
        disabled={!dismissible}
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "relative z-10 w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl",
          className,
        )}
      >
        {title ? <h2 className="mb-4 text-title font-semibold text-primary">{title}</h2> : null}
        <div className="text-body text-primary">{children}</div>
        {footer ? <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
