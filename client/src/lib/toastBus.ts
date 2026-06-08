export type ToastActionPayload = {
  actionLabel: string;
  onAction: () => void;
};

type ToastHandler = (payload: {
  message: string;
  variant?: "error" | "info" | "celebrate";
  action?: ToastActionPayload;
  durationMs?: number;
}) => void;

let handler: ToastHandler | null = null;

export function registerToastHandler(fn: ToastHandler | null) {
  handler = fn;
}

export function emitToast(message: string, variant: "error" | "info" = "error") {
  handler?.({ message, variant });
}

export function emitToastWithAction(
  message: string,
  actionLabel: string,
  onAction: () => void,
  variant: "error" | "info" = "info",
) {
  handler?.({
    message,
    variant,
    action: { actionLabel, onAction },
  });
}

export function celebrate(message: string) {
  handler?.({ message, variant: "celebrate", durationMs: 6000 });
}
