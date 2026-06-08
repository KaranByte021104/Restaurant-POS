import { useEffect, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import { registerToastHandler, type ToastActionPayload } from "../lib/toastBus";
import { cn } from "../lib/cn";
import { Button } from "../components/ui/Button";

type ToastState = {
  message: string;
  variant: "error" | "info" | "celebrate";
  action?: ToastActionPayload;
} | null;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState>(null);

  useEffect(() => {
    registerToastHandler((payload) => {
      setToast({
        message: payload.message,
        variant: payload.variant ?? "error",
        action: payload.action,
      });
      const timeout = payload.durationMs ?? (payload.action ? 8000 : 4500);
      window.setTimeout(() => setToast(null), timeout);
    });
    return () => registerToastHandler(null);
  }, []);

  return (
    <>
      {children}
      {toast ? (
        <div
          className={cn(
            "fixed bottom-6 left-1/2 z-50 flex max-w-md -translate-x-1/2 flex-col gap-2 rounded-lg border px-4 py-3 text-body shadow-soft sm:flex-row sm:items-center sm:gap-4",
            toast.variant === "error"
              ? "border-danger/30 bg-card text-primary"
              : toast.variant === "celebrate"
                ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-border bg-card text-primary",
          )}
          role="status"
        >
          <span className="flex flex-1 items-center gap-2">
            {toast.variant === "celebrate" ? <Star className="h-4 w-4 text-amber-500" /> : null}
            <span>{toast.message}</span>
          </span>
          {toast.action ? (
            <Button type="button" size="sm" variant="secondary" onClick={toast.action.onAction}>
              {toast.action.actionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
