let handler = null;
export function registerToastHandler(fn) {
    handler = fn;
}
export function emitToast(message, variant = "error") {
    handler?.({ message, variant });
}
export function emitToastWithAction(message, actionLabel, onAction, variant = "info") {
    handler?.({
        message,
        variant,
        action: { actionLabel, onAction },
    });
}
export function celebrate(message) {
    handler?.({ message, variant: "celebrate", durationMs: 6000 });
}
