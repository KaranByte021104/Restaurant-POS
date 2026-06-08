import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
function initials(name) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0)
        return "?";
    if (parts.length === 1)
        return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
export function Avatar({ name, imageUrl, className, ...rest }) {
    if (imageUrl) {
        return (_jsx("div", { className: cn("relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full bg-surface ring-1 ring-border", className), title: name, ...rest, children: _jsx("img", { src: imageUrl, alt: "", className: "h-full w-full object-cover" }) }));
    }
    return (_jsx("div", { className: cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-label font-semibold text-accent", className), title: name, ...rest, children: initials(name) }));
}
