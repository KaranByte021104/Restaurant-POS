import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { Check, CheckCircle2, Circle } from "lucide-react";
import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { Card } from "../ui/Card";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { useAuthStore } from "../../stores/auth";
const DISMISS_KEY = "pos-onboarding-complete-dismissed-at";
const TWENTY_FOUR_H_MS = 24 * 60 * 60 * 1000;
function checklistHref(id) {
    switch (id) {
        case "merchant_credentials":
            return "/app/settings/shop";
        case "outlet_and_register":
            return "/app/settings/outlets";
        case "onboarding_phase_3":
            return "/onboarding";
        case "menu_configured":
            return "/app/products";
        case "tax_configured":
            return "/app/settings/taxes";
        case "shift_opened_once":
            return "/app/settings/registers";
        default:
            return "/app/settings/shop";
    }
}
export function OnboardingChecklistWidget() {
    const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
    const q = useQuery({
        queryKey: ["auth", "merchant-onboarding-status"],
        queryFn: async () => {
            const res = await api.get("/auth/merchant/onboarding-status");
            return res.data;
        },
        enabled: isAuthenticated,
        staleTime: 60_000,
    });
    const allDone = useMemo(() => q.data?.checklist.every((c) => c.done), [q.data?.checklist]);
    const completePhase = useMemo(() => {
        if (!allDone || !q.data)
            return "incomplete";
        try {
            const raw = localStorage.getItem(DISMISS_KEY);
            if (!raw)
                return "congrats";
            const t = Number(raw);
            if (!Number.isFinite(t))
                return "congrats";
            if (Date.now() - t >= TWENTY_FOUR_H_MS)
                return "hidden";
            return "congrats";
        }
        catch {
            return "congrats";
        }
    }, [allDone, q.data]);
    useEffect(() => {
        if (allDone && q.isSuccess) {
            try {
                if (!localStorage.getItem(DISMISS_KEY)) {
                    localStorage.setItem(DISMISS_KEY, String(Date.now()));
                }
            }
            catch {
                /* ignore */
            }
        }
    }, [allDone, q.isSuccess]);
    if (!isAuthenticated)
        return null;
    if (q.isLoading)
        return null;
    if (q.isError) {
        return (_jsx(Card, { children: _jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(q.error) }) }));
    }
    if (!q.data)
        return null;
    if (completePhase === "hidden")
        return null;
    if (allDone && completePhase === "congrats") {
        return (_jsx(Card, { className: "border-emerald-500/30 bg-emerald-500/5", children: _jsxs("div", { className: "flex items-start gap-3", children: [_jsx(CheckCircle2, { className: "h-8 w-8 shrink-0 text-emerald-600", strokeWidth: 1.75 }), _jsxs("div", { children: [_jsx("p", { className: "text-heading font-semibold text-primary", children: "Your POS is fully configured!" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Great work \u2014 you're ready for service." })] })] }) }));
    }
    const pct = q.data.completionPercentage;
    return (_jsxs(Card, { children: [_jsx("p", { className: "text-label font-medium text-primary", children: "Setup checklist" }), _jsx("div", { className: "mt-3 h-2 overflow-hidden rounded-full bg-border", children: _jsx("div", { className: "h-full rounded-full bg-accent transition-all duration-500", style: { width: `${pct}%` } }) }), _jsxs("p", { className: "mt-2 text-label text-muted", children: [pct, "% complete"] }), _jsx("ul", { className: "mt-4 space-y-2", children: q.data.checklist.map((item) => (_jsxs("li", { className: "flex items-start gap-2 text-body", children: [item.done ? (_jsx(Check, { className: "mt-0.5 h-4 w-4 shrink-0 text-emerald-600", strokeWidth: 2.5 })) : (_jsx(Circle, { className: "mt-0.5 h-4 w-4 shrink-0 text-muted", strokeWidth: 1.5 })), item.done ? (_jsx("span", { className: "text-primary", children: item.label })) : (_jsx(Link, { to: checklistHref(item.id), className: "text-accent underline-offset-2 hover:underline", children: item.label }))] }, item.id))) })] }));
}
