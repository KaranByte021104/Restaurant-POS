import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { forwardRef } from "react";
import { cn } from "../../lib/cn";
import { Spinner } from "./Spinner";
const variantClass = {
    primary: "bg-accent text-white hover:opacity-90 disabled:opacity-50",
    secondary: "bg-card text-primary border border-border hover:bg-surface",
    ghost: "text-primary hover:bg-surface",
    destructive: "bg-danger text-white hover:opacity-90 disabled:opacity-50",
};
const sizeClass = {
    sm: "h-8 px-3 text-label",
    md: "h-9 px-4 text-body",
};
export const Button = forwardRef(function Button({ variant = "primary", size = "md", loading, disabled, className, children, type = "button", ...rest }, ref) {
    return (_jsxs("button", { ref: ref, type: type, disabled: disabled ?? loading, className: cn("inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface", variantClass[variant], sizeClass[size], className), ...rest, children: [loading ? _jsx(Spinner, { size: "sm" }) : null, children] }));
});
