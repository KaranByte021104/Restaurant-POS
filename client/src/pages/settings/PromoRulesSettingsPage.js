import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parse } from "date-fns";
import { useMemo, useState } from "react";
import { Button } from "../../components/ui/Button";
import { SlideOver } from "../../components/ui/SlideOver";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Divider } from "../../components/ui/Divider";
import { Toggle } from "../../components/ui/Toggle";
import { Input } from "../../components/ui/Input";
import { DatePicker } from "../../components/ui/DatePicker";
import { DaySelector } from "../../components/ui/DaySelector";
import { TimePicker } from "../../components/ui/TimePicker";
import { MultiSelectSearch } from "../../components/ui/MultiSelectSearch";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function formatHm(hhmm) {
    if (!hhmm)
        return "";
    try {
        const d = parse(hhmm, "HH:mm", new Date());
        return format(d, "h:mm a");
    }
    catch {
        return hhmm;
    }
}
function summarizeDays(days) {
    if (days.length === 0)
        return "—";
    if (days.length === 7)
        return "Every day";
    return [...days]
        .sort((a, b) => a - b)
        .map((d) => DOW[d] ?? d)
        .join(", ");
}
function summarizeWindow(row) {
    if (row.ruleType === "day_based")
        return summarizeDays(row.activeDays);
    if (!row.startTime || !row.endTime)
        return summarizeDays(row.activeDays);
    return `${summarizeDays(row.activeDays)} · ${formatHm(row.startTime)} – ${formatHm(row.endTime)}`;
}
function appliesSummary(row) {
    if (row.appliesTo === "all_items")
        return "All items";
    if (row.appliesTo === "category")
        return `${row.categoryIds.length} categories`;
    return `${row.itemIds.length} items`;
}
function discountSummary(row) {
    if (row.discountType === "percentage")
        return `${row.discountValue}% off`;
    return `${formatCurrency(row.discountValue)} off`;
}
function restrictionSummary(row) {
    if (!row.serviceModeRestriction.length)
        return null;
    const map = { dine_in: "Dine-in", takeaway: "Takeaway", delivery: "Delivery" };
    return `Excludes: ${row.serviceModeRestriction.map((m) => map[m]).join(", ")}`;
}
function statusDisplay(row) {
    if (row.status === "inactive")
        return { label: "Inactive", variant: "neutral" };
    if (row.effectiveFrom) {
        const from = new Date(row.effectiveFrom);
        if (from > new Date())
            return { label: "Scheduled", variant: "warning" };
    }
    return { label: "Active", variant: "success" };
}
export function PromoRulesSettingsPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const canManage = usePermission("canManageMenu");
    const [panelOpen, setPanelOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [name, setName] = useState("");
    const [ruleType, setRuleType] = useState("combined");
    const [activeDays, setActiveDays] = useState([1, 2, 3, 4, 5]);
    const [startTime, setStartTime] = useState("15:00");
    const [endTime, setEndTime] = useState("18:00");
    const [appliesTo, setAppliesTo] = useState("all_items");
    const [categoryIds, setCategoryIds] = useState([]);
    const [itemIds, setItemIds] = useState([]);
    const [discountType, setDiscountType] = useState("percentage");
    const [discountValue, setDiscountValue] = useState("10");
    const [excludeDineIn, setExcludeDineIn] = useState(false);
    const [excludeTakeaway, setExcludeTakeaway] = useState(false);
    const [excludeDelivery, setExcludeDelivery] = useState(false);
    const [effectiveFrom, setEffectiveFrom] = useState(null);
    const [effectiveUntil, setEffectiveUntil] = useState(null);
    const [applyMode, setApplyMode] = useState("order_once");
    const listQuery = useQuery({
        queryKey: outletId ? queryKeys.settings.promoRules(outletId) : ["promoRules", "none"],
        queryFn: async () => {
            const res = await api.get("/settings/promo-rules");
            return res.data.rules;
        },
        enabled: Boolean(outletId && canManage),
    });
    const categoriesQuery = useQuery({
        queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/categories");
            return res.data;
        },
        enabled: Boolean(outletId && canManage),
    });
    const itemsQuery = useQuery({
        queryKey: outletId ? queryKeys.menu.items(outletId) : ["menu", "items", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/items");
            return res.data;
        },
        enabled: Boolean(outletId && canManage),
    });
    const categoryPills = useMemo(() => {
        const out = [];
        const walk = (nodes) => {
            for (const n of nodes) {
                out.push({ id: n.id, label: n.name });
                walk(n.children);
            }
        };
        walk(categoriesQuery.data ?? []);
        return out;
    }, [categoriesQuery.data]);
    const itemOptions = useMemo(() => {
        return (itemsQuery.data ?? []).map((i) => ({ id: i.id, label: i.name }));
    }, [itemsQuery.data]);
    const invalidate = async () => {
        if (outletId) {
            await queryClient.invalidateQueries({ queryKey: queryKeys.settings.promoRules(outletId) });
            await queryClient.invalidateQueries({ queryKey: ["promoRules", outletId] });
            await queryClient.invalidateQueries({ queryKey: ["orders"] });
            await queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
        }
    };
    const createMutation = useMutation({
        mutationFn: async (body) => {
            const res = await api.post("/settings/promo-rules", body);
            return res.data;
        },
        onSuccess: async (_, variables) => {
            await invalidate();
            const n = String(variables.name ?? "Rule");
            emitToast(`Promo rule created — ${n}`, "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const patchMutation = useMutation({
        mutationFn: async (p) => {
            const res = await api.patch(`/settings/promo-rules/${p.id}`, p.body);
            return res.data;
        },
        onSuccess: async () => {
            await invalidate();
            emitToast("Promo rule updated.", "info");
            closePanel();
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const statusMutation = useMutation({
        mutationFn: async (p) => {
            await api.patch(`/settings/promo-rules/${p.id}`, { status: p.status });
        },
        onSuccess: () => void invalidate(),
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/settings/promo-rules/${id}`);
        },
        onSuccess: () => void invalidate(),
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const closePanel = () => {
        setPanelOpen(false);
        setEditing(null);
        setName("");
        setRuleType("combined");
        setActiveDays([1, 2, 3, 4, 5]);
        setStartTime("15:00");
        setEndTime("18:00");
        setAppliesTo("all_items");
        setCategoryIds([]);
        setItemIds([]);
        setDiscountType("percentage");
        setDiscountValue("10");
        setExcludeDineIn(false);
        setExcludeTakeaway(false);
        setExcludeDelivery(false);
        setEffectiveFrom(null);
        setEffectiveUntil(null);
        setApplyMode("order_once");
    };
    const openCreate = () => {
        closePanel();
        setPanelOpen(true);
    };
    const openEdit = (row) => {
        setEditing(row);
        setName(row.name);
        setRuleType(row.ruleType);
        setActiveDays(row.activeDays.length ? [...row.activeDays] : [1, 2, 3, 4, 5]);
        setStartTime(row.startTime ?? "15:00");
        setEndTime(row.endTime ?? "18:00");
        setAppliesTo(row.appliesTo);
        setCategoryIds([...row.categoryIds]);
        setItemIds([...row.itemIds]);
        setDiscountType(row.discountType);
        setDiscountValue(String(row.discountValue));
        setExcludeDineIn(row.serviceModeRestriction.includes("dine_in"));
        setExcludeTakeaway(row.serviceModeRestriction.includes("takeaway"));
        setExcludeDelivery(row.serviceModeRestriction.includes("delivery"));
        setEffectiveFrom(row.effectiveFrom ? new Date(row.effectiveFrom) : null);
        setEffectiveUntil(row.effectiveUntil ? new Date(row.effectiveUntil) : null);
        setApplyMode(row.applyMode === "per_line" ? "per_line" : "order_once");
        setPanelOpen(true);
    };
    const buildBody = () => {
        if (!name.trim()) {
            emitToast("Enter a rule name.", "info");
            return null;
        }
        const val = parseFloat(discountValue);
        if (!Number.isFinite(val) || val <= 0) {
            emitToast("Enter a valid discount value.", "info");
            return null;
        }
        if (discountType === "percentage" && val > 100) {
            emitToast("Percentage cannot exceed 100.", "info");
            return null;
        }
        const daysForApi = ruleType === "time_based" ? ALL_DAYS : activeDays.length ? activeDays : null;
        if (!daysForApi?.length) {
            emitToast("Select at least one day.", "info");
            return null;
        }
        let start = null;
        let end = null;
        if (ruleType === "time_based" || ruleType === "combined") {
            start = startTime;
            end = endTime;
            if (!start || !end) {
                emitToast("Start and end time are required.", "info");
                return null;
            }
        }
        if (appliesTo === "category" && categoryIds.length === 0) {
            emitToast("Select at least one category.", "info");
            return null;
        }
        if (appliesTo === "specific_items" && itemIds.length === 0) {
            emitToast("Select at least one item.", "info");
            return null;
        }
        const restriction = [];
        if (excludeDineIn)
            restriction.push("dine_in");
        if (excludeTakeaway)
            restriction.push("takeaway");
        if (excludeDelivery)
            restriction.push("delivery");
        return {
            name: name.trim(),
            ruleType,
            activeDays: daysForApi,
            startTime: start,
            endTime: end,
            appliesTo,
            categoryIds: appliesTo === "category" ? categoryIds : [],
            itemIds: appliesTo === "specific_items" ? itemIds : [],
            discountType,
            discountValue: val,
            serviceModeRestriction: restriction,
            effectiveFrom: effectiveFrom ? effectiveFrom.toISOString() : null,
            effectiveUntil: effectiveUntil ? effectiveUntil.toISOString() : null,
            applyMode,
        };
    };
    const submit = () => {
        const body = buildBody();
        if (!body)
            return;
        if (editing) {
            patchMutation.mutate({ id: editing.id, body });
        }
        else {
            createMutation.mutate(body);
        }
    };
    const toggleCategory = (id) => {
        setCategoryIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };
    const previewDiscount = discountType === "percentage"
        ? `Customers save ${discountValue}% on eligible items`
        : `Customers save ${formatCurrency(parseFloat(discountValue) || 0)} per eligible item`;
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet." });
    }
    if (!canManage) {
        return _jsx("p", { className: "text-body text-muted", children: "You don't have permission." });
    }
    const rows = listQuery.data ?? [];
    const busy = createMutation.isPending || patchMutation.isPending;
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-xl font-semibold text-primary", children: "Promo rules" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Staff choose when to apply these on the order or bill; nothing runs until they turn a promo on." })] }), _jsx(Button, { type: "button", onClick: openCreate, children: "Add rule" })] }), listQuery.isLoading ? (_jsx("p", { className: "text-muted", children: "Loading\u2026" })) : listQuery.isError ? (_jsx("p", { className: "text-danger", children: "Could not load promo rules." })) : (_jsx("ul", { className: "grid gap-4 md:grid-cols-2", children: rows.map((row) => {
                    const st = statusDisplay(row);
                    const restrict = restrictionSummary(row);
                    return (_jsx("li", { children: _jsxs(Card, { className: "flex h-full flex-col gap-3 p-4", children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "font-semibold text-primary", children: row.name }), _jsx(Badge, { variant: st.variant, className: "mt-1", children: st.label })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "text-label text-muted", children: "Active" }), _jsx(Toggle, { checked: row.status === "active", disabled: statusMutation.isPending, "aria-label": `${row.name} active`, onChange: (on) => statusMutation.mutate({ id: row.id, status: on ? "active" : "inactive" }) })] })] }), _jsx("p", { className: "text-body text-muted", children: summarizeWindow(row) }), _jsx("p", { className: "text-body text-primary", children: appliesSummary(row) }), _jsx("p", { className: "text-body font-medium text-accent", children: discountSummary(row) }), _jsx("p", { className: "text-[11px] text-muted", children: row.applyMode === "per_line"
                                        ? "Applies per matching line"
                                        : "One discount on eligible subtotal (recommended for BOGO-style)" }), restrict ? _jsx("p", { className: "text-label text-muted", children: restrict }) : null, _jsxs("div", { className: "mt-auto flex flex-wrap gap-2 pt-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => openEdit(row), children: "Edit" }), _jsx(Button, { type: "button", size: "sm", variant: "ghost", onClick: () => {
                                                if (window.confirm(`Deactivate “${row.name}”?`))
                                                    deleteMutation.mutate(row.id);
                                            }, children: "Delete" })] })] }) }, row.id));
                }) })), _jsx(SlideOver, { isOpen: panelOpen, onClose: closePanel, title: editing ? "Edit promo rule" : "Add promo rule", className: "max-w-4xl", children: _jsxs("div", { className: "space-y-6", children: [_jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Rule identity" }), _jsx(Input, { className: "mt-2", label: "Name", value: name, onChange: (e) => setName(e.target.value) })] }), _jsx(Divider, {}), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "When does this rule apply?" }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: ruleType === "time_based" ? "primary" : "secondary", onClick: () => setRuleType("time_based"), children: "Time-based" }), _jsx(Button, { type: "button", size: "sm", variant: ruleType === "day_based" ? "primary" : "secondary", onClick: () => setRuleType("day_based"), children: "Day-based" }), _jsx(Button, { type: "button", size: "sm", variant: ruleType === "combined" ? "primary" : "secondary", onClick: () => setRuleType("combined"), children: "Combined" })] }), ruleType === "day_based" || ruleType === "combined" ? (_jsxs("div", { className: "mt-2", children: [_jsx("p", { className: "mb-2 text-label text-muted", children: "Days" }), _jsx(DaySelector, { value: activeDays, onChange: setActiveDays })] })) : null, ruleType === "time_based" || ruleType === "combined" ? (_jsxs("div", { className: "mt-3 flex flex-wrap gap-4", children: [_jsxs("div", { children: [_jsx("p", { className: "mb-1 text-label text-muted", children: "Start" }), _jsx(TimePicker, { value: startTime, onChange: setStartTime })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-1 text-label text-muted", children: "End" }), _jsx(TimePicker, { value: endTime, onChange: setEndTime })] })] })) : null] }), _jsx(Divider, {}), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Effective dates (optional)" }), _jsxs("div", { className: "flex flex-wrap items-center gap-4", children: [_jsxs("div", { children: [_jsx("p", { className: "mb-1 text-label text-muted", children: "From" }), _jsx(DatePicker, { value: effectiveFrom, onChange: setEffectiveFrom })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-1 text-label text-muted", children: "Until" }), _jsx(DatePicker, { value: effectiveUntil, onChange: setEffectiveUntil })] })] })] }), _jsx(Divider, {}), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "What does it apply to?" }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: appliesTo === "all_items" ? "primary" : "secondary", onClick: () => setAppliesTo("all_items"), children: "All items" }), _jsx(Button, { type: "button", size: "sm", variant: appliesTo === "category" ? "primary" : "secondary", onClick: () => setAppliesTo("category"), children: "By category" }), _jsx(Button, { type: "button", size: "sm", variant: appliesTo === "specific_items" ? "primary" : "secondary", onClick: () => setAppliesTo("specific_items"), children: "Specific items" })] }), appliesTo === "category" ? (_jsx("div", { className: "mt-2 flex flex-wrap gap-2", children: categoryPills.map((c) => {
                                        const on = categoryIds.includes(c.id);
                                        return (_jsx("button", { type: "button", onClick: () => toggleCategory(c.id), className: `rounded-full border px-3 py-1.5 text-body transition-colors ${on
                                                ? "border-accent bg-accent/15 text-accent ring-1 ring-inset ring-accent/30"
                                                : "border-border bg-card text-primary"}`, children: c.label }, c.id));
                                    }) })) : null, appliesTo === "specific_items" ? (_jsx(MultiSelectSearch, { className: "mt-2", options: itemOptions, selectedIds: itemIds, onChange: setItemIds, placeholder: "Search menu items\u2026" })) : null] }), _jsx(Divider, {}), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Service mode restriction (optional)" }), _jsx("p", { className: "text-label text-muted", children: "Selected modes are excluded from this promotion." }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: excludeDineIn ? "primary" : "secondary", onClick: () => setExcludeDineIn((x) => !x), children: "Dine-in" }), _jsx(Button, { type: "button", size: "sm", variant: excludeTakeaway ? "primary" : "secondary", onClick: () => setExcludeTakeaway((x) => !x), children: "Takeaway" }), _jsx(Button, { type: "button", size: "sm", variant: excludeDelivery ? "primary" : "secondary", onClick: () => setExcludeDelivery((x) => !x), children: "Delivery" })] })] }), _jsx(Divider, {}), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Discount" }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: discountType === "percentage" ? "primary" : "secondary", onClick: () => setDiscountType("percentage"), children: "Percentage" }), _jsx(Button, { type: "button", size: "sm", variant: discountType === "flat" ? "primary" : "secondary", onClick: () => setDiscountType("flat"), children: "Flat amount" })] }), _jsxs("label", { className: "block max-w-xs", children: [_jsx("span", { className: "mb-1 block text-label text-muted", children: "Value" }), _jsxs("div", { className: "relative", children: [discountType === "flat" ? (_jsx("span", { className: "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted", children: "\u20B9" })) : null, _jsx("input", { className: `w-full rounded-lg border border-border bg-card py-2 text-body text-primary ${discountType === "flat" ? "pl-8 pr-3" : "px-3 pr-8"}`, inputMode: "decimal", value: discountValue, onChange: (e) => setDiscountValue(e.target.value) }), discountType === "percentage" ? (_jsx("span", { className: "pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted", children: "%" })) : null] })] }), _jsx("p", { className: "text-body text-muted", children: previewDiscount })] }), _jsx(Divider, {}), _jsxs("section", { className: "space-y-3", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "How it applies" }), _jsx("p", { className: "text-body text-muted", children: "Choose whether staff get one discount row on the bill for all eligible items, or a separate discount on every matching line." }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: applyMode === "order_once" ? "primary" : "secondary", onClick: () => setApplyMode("order_once"), children: "One bill discount" }), _jsx(Button, { type: "button", size: "sm", variant: applyMode === "per_line" ? "primary" : "secondary", onClick: () => setApplyMode("per_line"), children: "Per matching line" })] })] }), _jsxs("div", { className: "flex justify-end gap-2 border-t border-border pt-4", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: closePanel, children: "Cancel" }), _jsx(Button, { type: "button", onClick: submit, loading: busy, children: editing ? "Save" : "Create" })] })] }) })] }));
}
