import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
export function Divider({ className, ...rest }) {
    return _jsx("hr", { className: cn("border-0 border-t border-border", className), ...rest });
}
