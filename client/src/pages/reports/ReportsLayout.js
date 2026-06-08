import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Lock } from "lucide-react";
import { Outlet } from "react-router-dom";
import { Card } from "../../components/ui/Card";
import { usePermission } from "../../hooks/usePermission";
export function ReportsLayout() {
    const canView = usePermission("can_view_reports");
    if (!canView) {
        return (_jsx("div", { className: "flex min-h-[50vh] items-center justify-center p-4", children: _jsxs(Card, { className: "max-w-md space-y-4 p-8 text-center shadow-soft", children: [_jsx("div", { className: "flex justify-center", children: _jsx("span", { className: "flex h-14 w-14 items-center justify-center rounded-full bg-surface text-muted", children: _jsx(Lock, { className: "h-7 w-7", strokeWidth: 1.5, "aria-hidden": true }) }) }), _jsx("h1", { className: "text-heading font-semibold text-primary", children: "Access denied" }), _jsx("p", { className: "text-body text-muted", children: "You don't have access to reports." })] }) }));
    }
    return (_jsx(_Fragment, { children: _jsx(Outlet, {}) }));
}
