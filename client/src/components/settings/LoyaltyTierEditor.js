import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { Info, Lock, Plus, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { getApiErrorMessage } from "../../lib/apiErrors";
function toTwo(n) {
    return Number(n.toFixed(2));
}
function computedMaxSpend(tiers, idx) {
    if (idx >= tiers.length - 1)
        return null;
    return toTwo(Math.max(0, Number(tiers[idx + 1]?.minSpend ?? 0) - 0.01));
}
function nextMinFromMax(maxSpend) {
    return toTwo(maxSpend + 0.01);
}
export function LoyaltyTierEditor({ merchantId, enabled }) {
    const queryClient = useQueryClient();
    const tiersQuery = useQuery({
        queryKey: queryKeys.loyaltyTiers(merchantId),
        queryFn: async () => (await api.get("/settings/loyalty-tiers")).data,
        enabled: Boolean(merchantId && enabled),
    });
    const form = useForm({
        defaultValues: { tiers: [] },
        mode: "onChange",
    });
    const { control, register, handleSubmit, setValue, watch, reset, setError, clearErrors, formState } = form;
    const { fields, remove, replace } = useFieldArray({ control, name: "tiers" });
    const tiers = watch("tiers");
    const [maxSpendDrafts, setMaxSpendDrafts] = useState({});
    useEffect(() => {
        if (!tiersQuery.data)
            return;
        const rows = tiersQuery.data
            .sort((a, b) => a.tierOrder - b.tierOrder)
            .map((t) => ({
            tierName: t.tierName,
            tierOrder: t.tierOrder,
            minSpend: t.minSpend,
            colorHex: t.colorHex,
        }));
        if (rows.length >= 1) {
            rows[0].minSpend = 0;
        }
        replace(rows);
        setMaxSpendDrafts({});
    }, [tiersQuery.data, replace]);
    useEffect(() => {
        clearErrors();
        const lowered = new Map();
        tiers.forEach((row, idx) => {
            const name = row.tierName.trim().toLowerCase();
            if (!name)
                return;
            const arr = lowered.get(name) ?? [];
            arr.push(idx);
            lowered.set(name, arr);
        });
        for (const idxs of lowered.values()) {
            if (idxs.length > 1) {
                idxs.forEach((idx) => setError(`tiers.${idx}.tierName`, { message: "Tier names must be unique." }));
            }
        }
        for (let i = 1; i < tiers.length; i += 1) {
            if (Number(tiers[i]?.minSpend ?? 0) <= Number(tiers[i - 1]?.minSpend ?? 0)) {
                setError(`tiers.${i}.minSpend`, { message: "Must be greater than previous tier minimum spend." });
            }
        }
        if (tiers.length > 0 && Number(tiers[0]?.minSpend ?? 0) !== 0) {
            setValue("tiers.0.minSpend", 0, { shouldDirty: true, shouldValidate: true });
            setError("tiers.0.minSpend", { message: "Base tier minimum spend is always 0." });
        }
    }, [tiers, clearErrors, setError, setValue]);
    const saveMutation = useMutation({
        mutationFn: async (payload) => (await api.put("/settings/loyalty-tiers", {
            tiers: payload.tiers.map((t, idx, arr) => ({
                tierName: t.tierName.trim(),
                tierOrder: idx + 1,
                minSpend: idx === 0 ? 0 : toTwo(Number(t.minSpend ?? 0)),
                maxSpend: idx === arr.length - 1 ? null : computedMaxSpend(arr, idx),
                colorHex: t.colorHex?.trim() || null,
            })),
        })).data,
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.loyaltyTiers(merchantId) });
            void queryClient.invalidateQueries({ queryKey: ["customerDetail"] });
            void queryClient.invalidateQueries({ queryKey: ["customers"] });
            void queryClient.invalidateQueries({ queryKey: ["customerSearch"] });
            emitToast("Loyalty tiers updated — customer tiers are being re-evaluated.", "info");
            emitToast("This may take a moment for large customer lists.", "info");
        },
        onError: (e) => emitToast(getApiErrorMessage(e), "error"),
    });
    const canAdd = fields.length < 6;
    const canDelete = fields.length > 2;
    const palette = ["#B45309", "#64748B", "#B45309", "#7C3AED", "#0F766E", "#E11D48"];
    const isDirty = useMemo(() => formState.isDirty, [formState.isDirty]);
    const handleMaxSpendChange = (fieldId, idx, raw) => {
        if (idx >= tiers.length - 1)
            return;
        setMaxSpendDrafts((old) => ({ ...old, [fieldId]: raw }));
        if (raw.trim() === "")
            return;
        const currentMin = Number(tiers[idx]?.minSpend ?? 0);
        const parsed = Number(raw);
        if (!Number.isFinite(parsed))
            return;
        const safeMax = toTwo(Math.max(currentMin, parsed));
        const nextMin = nextMinFromMax(safeMax);
        setValue(`tiers.${idx + 1}.minSpend`, nextMin, { shouldDirty: true, shouldValidate: true });
    };
    const handleMaxSpendBlur = (fieldId, idx) => {
        if (idx >= tiers.length - 1)
            return;
        const raw = (maxSpendDrafts[fieldId] ?? "").trim();
        const currentMin = Number(tiers[idx]?.minSpend ?? 0);
        if (raw === "") {
            const fallback = Number(computedMaxSpend(tiers, idx) ?? currentMin).toFixed(2);
            setMaxSpendDrafts((old) => ({ ...old, [fieldId]: fallback }));
            return;
        }
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) {
            const fallback = Number(computedMaxSpend(tiers, idx) ?? currentMin).toFixed(2);
            setMaxSpendDrafts((old) => ({ ...old, [fieldId]: fallback }));
            return;
        }
        const safeMax = toTwo(Math.max(currentMin, parsed));
        const nextMin = nextMinFromMax(safeMax);
        setValue(`tiers.${idx + 1}.minSpend`, nextMin, { shouldDirty: true, shouldValidate: true });
        setMaxSpendDrafts((old) => ({ ...old, [fieldId]: safeMax.toFixed(2) }));
    };
    if (!enabled)
        return null;
    if (tiersQuery.isLoading)
        return _jsx("p", { className: "text-body text-muted", children: "Loading tier configuration\u2026" });
    if (tiersQuery.isError)
        return _jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(tiersQuery.error) });
    return (_jsxs("div", { className: "space-y-4 rounded-xl border border-border bg-surface/40 p-3", children: [_jsxs("div", { className: "flex items-start gap-2", children: [_jsx("h4", { className: "text-body font-semibold text-primary", children: "Tier Configuration" }), _jsx("span", { title: "Define the spending ranges that qualify customers for each loyalty tier. Changes apply immediately to all customers.", children: _jsx(Info, { className: "mt-0.5 h-4 w-4 text-muted" }) })] }), _jsxs("div", { className: "space-y-3", children: [fields.map((field, idx) => {
                        const isFirst = idx === 0;
                        const isLast = idx === fields.length - 1;
                        const maxSpend = computedMaxSpend(tiers, idx);
                        const maxSpendDisplay = maxSpendDrafts[field.id] ?? Number(maxSpend ?? 0).toFixed(2);
                        return (_jsxs("div", { className: "grid gap-2 rounded-lg border border-border bg-card p-3 md:grid-cols-12", children: [_jsx(Input, { className: "md:col-span-3", label: "Tier Name", ...register(`tiers.${idx}.tierName`), error: formState.errors.tiers?.[idx]?.tierName?.message }), _jsxs("div", { className: "md:col-span-3", children: [_jsx(Input, { label: "Minimum Spend", type: "number", step: "0.01", disabled: isFirst, value: isFirst ? "0" : undefined, ...register(`tiers.${idx}.minSpend`, { valueAsNumber: true }), error: formState.errors.tiers?.[idx]?.minSpend?.message }), isFirst ? (_jsxs("p", { className: "mt-1 inline-flex items-center gap-1 text-label text-muted", children: [_jsx(Lock, { className: "h-3 w-3" }), " The base tier always starts at Rs 0."] })) : null] }), _jsxs("div", { className: "md:col-span-3", children: [_jsx("label", { className: "text-label uppercase tracking-wide text-muted", children: "Maximum Spend" }), isLast ? (_jsx("p", { className: "rounded-lg border border-border bg-surface px-3 py-2 text-body text-primary", children: "No limit" })) : (_jsx(Input, { type: "number", step: "0.01", value: maxSpendDisplay, onChange: (e) => handleMaxSpendChange(field.id, idx, e.target.value), onBlur: () => handleMaxSpendBlur(field.id, idx) }))] }), _jsxs("div", { className: "md:col-span-2", children: [_jsx("label", { className: "text-label uppercase tracking-wide text-muted", children: "Colour" }), _jsx("div", { className: "mt-1 flex flex-wrap gap-1", children: palette.map((c) => (_jsx("button", { type: "button", className: "h-6 w-6 rounded border border-border", style: { backgroundColor: c }, onClick: () => setValue(`tiers.${idx}.colorHex`, c, { shouldDirty: true }) }, `${field.id}-${c}`))) }), _jsx(Input, { className: "mt-1", placeholder: "#64748B", ...register(`tiers.${idx}.colorHex`) })] }), _jsx("div", { className: "md:col-span-1 md:self-end", children: _jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: !canDelete, title: !canDelete ? "Minimum 2 tiers required" : "Delete tier", onClick: () => {
                                            if (!canDelete)
                                                return;
                                            remove(idx);
                                            const next = watch("tiers");
                                            next.forEach((_, i) => setValue(`tiers.${i}.tierOrder`, i + 1, { shouldDirty: true }));
                                        }, children: _jsx(Trash2, { className: "h-4 w-4" }) }) })] }, field.id));
                    }), canAdd ? (_jsxs(Button, { type: "button", variant: "secondary", size: "sm", className: "gap-1", onClick: () => {
                            const rows = [...watch("tiers")];
                            const last = rows[rows.length - 1];
                            const newMin = Math.max(0, Number(last?.minSpend ?? 0) + 1);
                            const highest = rows.pop();
                            reset({
                                tiers: [
                                    ...rows,
                                    {
                                        tierName: "",
                                        tierOrder: rows.length + 1,
                                        minSpend: newMin,
                                        colorHex: "#64748B",
                                    },
                                    highest ?? {
                                        tierName: "Top Tier",
                                        tierOrder: rows.length + 2,
                                        minSpend: newMin + 1,
                                        colorHex: "#7C3AED",
                                    },
                                ].map((r, i) => ({ ...r, tierOrder: i + 1 })),
                            });
                        }, children: [_jsx(Plus, { className: "h-4 w-4" }), "Add Tier"] })) : null, _jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "button", loading: saveMutation.isPending, disabled: !isDirty || !formState.isValid, onClick: () => void handleSubmit((v) => saveMutation.mutate(v))(), children: "Save Tier Configuration" }) })] })] }));
}
