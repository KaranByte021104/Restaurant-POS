import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
export function StatusTimeline({ steps }) {
    return (_jsx("ol", { className: "space-y-3", children: steps.map((s, i) => (_jsxs("li", { className: "relative flex items-start gap-3", children: [_jsx("span", { className: cn("relative mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", s.danger
                        ? "border-danger bg-danger/15"
                        : s.completed
                            ? "border-accent bg-accent"
                            : s.current
                                ? "border-accent bg-accent/20"
                                : "border-border bg-card") }), i < steps.length - 1 ? _jsx("span", { className: "absolute left-[7px] top-5 h-5 w-px bg-border", "aria-hidden": true }) : null, _jsx("span", { className: cn("text-body", s.danger ? "text-danger" : s.current ? "font-medium text-primary" : "text-muted"), children: s.label })] }, s.label))) }));
}
