import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, Package, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../ui/Button";
export function InventoryAlertsBanner({ data, onDismiss, onOpenExpiryReport }) {
    const navigate = useNavigate();
    const low = data.lowStockAlerts.length;
    const exp = data.expiryAlerts.length;
    return (_jsxs("div", { className: "mb-4 flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-body text-primary", role: "status", children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsxs("div", { className: "flex items-center gap-2 font-medium text-primary", children: [_jsx(AlertTriangle, { className: "h-5 w-5 shrink-0 text-warning", strokeWidth: 1.75, "aria-hidden": true }), "Inventory alerts"] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: onDismiss, "aria-label": "Dismiss alerts banner", children: _jsx(X, { className: "h-4 w-4", strokeWidth: 1.75 }) })] }), _jsxs("div", { className: "flex flex-wrap gap-4", children: [_jsxs("button", { type: "button", className: "inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-surface", onClick: () => navigate("/app/inventory?lowStock=1"), children: [_jsx(Package, { className: "h-4 w-4 text-danger", strokeWidth: 1.75, "aria-hidden": true }), _jsxs("span", { children: [_jsx("span", { className: "font-semibold text-primary", children: low }), " low stock", low > 0 ? _jsx("span", { className: "text-muted", children: " \u2014 review reorder levels" }) : null] })] }), _jsxs("button", { type: "button", className: "inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-surface", onClick: () => {
                            if (onOpenExpiryReport)
                                onOpenExpiryReport();
                            else
                                navigate("/app/inventory?expiring=1");
                        }, children: [_jsx(AlertTriangle, { className: "h-4 w-4 text-warning", strokeWidth: 1.75, "aria-hidden": true }), _jsxs("span", { children: [_jsx("span", { className: "font-semibold text-primary", children: exp }), " expiring soon", exp > 0 ? _jsx("span", { className: "text-muted", children: " \u2014 check batch dates" }) : null] })] })] })] }));
}
