import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Toggle } from "../../components/ui/Toggle";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
import { cn } from "../../lib/cn";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { getPrintSettings, savePrintSettings } from "../../lib/printSettings";
import { LoyaltyTierEditor } from "../../components/settings/LoyaltyTierEditor";
function SectionCard({ title, defaultOpen, children, }) {
    const [open, setOpen] = useState(defaultOpen);
    return (_jsxs(Card, { className: "p-0", children: [_jsxs("button", { type: "button", className: "flex w-full items-center gap-2 px-5 py-4 text-left text-heading font-semibold text-primary", onClick: () => setOpen((o) => !o), children: [open ? _jsx(ChevronDown, { className: "h-5 w-5 shrink-0" }) : _jsx(ChevronRight, { className: "h-5 w-5 shrink-0" }), title] }), open ? _jsx("div", { className: "border-t border-border px-5 py-4", children: children }) : null] }));
}
const orderingSchema = z.object({
    duplicateOrderWindowMinutes: z.coerce.number().int().min(1).max(60),
    enableKot: z.boolean(),
    receiptFooterText: z.string().optional(),
});
const billingSchema = z.object({
    receiptFormat: z.enum(["print", "digital", "both"]),
    billPrefix: z.string().min(1).max(40),
    discountRequiresManager: z.boolean(),
    discountManagerThresholdPercent: z.coerce.number().min(0).max(100),
    tipEnabled: z.boolean(),
    tipAttribution: z.enum(["pooled", "staff_attributed"]),
});
const inventorySchema = z.object({
    inventoryEnabled: z.boolean(),
});
const loyaltySchema = z
    .object({
    loyaltyEnabled: z.boolean(),
    loyaltyEarnRate: z.coerce.number().optional(),
    loyaltyRedeemRate: z.coerce.number().optional(),
    loyaltyMinRedeem: z.coerce.number().min(0),
})
    .superRefine((data, ctx) => {
    if (!data.loyaltyEnabled)
        return;
    const er = data.loyaltyEarnRate;
    const rr = data.loyaltyRedeemRate;
    if (er == null || !Number.isFinite(er) || er <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["loyaltyEarnRate"], message: "Required when loyalty is on" });
    }
    if (rr == null || !Number.isFinite(rr) || rr <= 0) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["loyaltyRedeemRate"],
            message: "Required when loyalty is on",
        });
    }
});
const reservationsSchema = z.object({
    defaultReservationSlotMinutes: z.coerce.number().int().min(5).max(1440),
});
function kitchenStationsFromCategories(roots) {
    const out = new Set();
    const walk = (n) => {
        const k = n.kitchenStation?.trim();
        if (k)
            out.add(k);
        for (const c of n.children)
            walk(c);
    };
    roots.forEach(walk);
    return [...out].sort((a, b) => a.localeCompare(b));
}
function Segmented({ value, onChange, options }) {
    return (_jsx("div", { className: "inline-flex rounded-lg border border-border bg-surface p-0.5", children: options.map((o) => (_jsx("button", { type: "button", className: cn("rounded-md px-3 py-1.5 text-label transition-colors", value === o.value ? "bg-card font-medium text-accent shadow-sm" : "text-muted hover:text-primary"), onClick: () => onChange(o.value), children: o.label }, o.value))) }));
}
export function PreferencesSettingsPage() {
    const queryClient = useQueryClient();
    const outletId = useEffectiveOutletId() ?? "";
    const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
    const userRole = useAuthStore((s) => s.user?.role);
    const loyaltyRatesAutoSaveAsOwner = userRole === "owner";
    const prefsQuery = useQuery({
        queryKey: queryKeys.settings.preferences.detail(outletId),
        queryFn: async () => {
            const res = await api.get("/settings/preferences");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const patchSection = useMutation({
        mutationFn: async (body) => {
            const res = await api.patch("/settings/preferences", body);
            return res.data;
        },
    });
    const invalidatePrefs = () => {
        queryClient.invalidateQueries({ queryKey: queryKeys.settings.preferences.all });
        queryClient.invalidateQueries({ queryKey: queryKeys.settings.preferences.detail(outletId) });
        queryClient.invalidateQueries({ queryKey: ["orders"] });
        queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
    };
    const persistPatch = (body, successMessage) => {
        patchSection.mutate(body, {
            onSuccess: () => {
                invalidatePrefs();
                emitToast(successMessage, "info");
            },
            onError: (e) => emitToast(getApiErrorMessage(e), "error"),
        });
    };
    /** Owners: loyalty earn / redeem / min fields save on blur (no Save rates button). */
    const persistLoyaltyRatesIfValid = () => {
        const v = loyaltyForm.getValues();
        if (!v.loyaltyEnabled)
            return;
        const parsed = loyaltySchema.safeParse(v);
        if (!parsed.success)
            return;
        persistPatch({
            loyaltyEnabled: true,
            loyaltyEarnRate: parsed.data.loyaltyEarnRate,
            loyaltyRedeemRate: parsed.data.loyaltyRedeemRate,
            loyaltyMinRedeem: parsed.data.loyaltyMinRedeem,
        }, "Loyalty rates saved.");
    };
    const orderingForm = useForm({
        resolver: zodResolver(orderingSchema),
        values: prefsQuery.data
            ? {
                duplicateOrderWindowMinutes: prefsQuery.data.duplicateOrderWindowMinutes,
                enableKot: prefsQuery.data.enableKot,
                receiptFooterText: prefsQuery.data.receiptFooterText ?? "",
            }
            : undefined,
    });
    const billingForm = useForm({
        resolver: zodResolver(billingSchema),
        values: prefsQuery.data
            ? {
                receiptFormat: prefsQuery.data.receiptFormat,
                billPrefix: prefsQuery.data.billPrefix,
                discountRequiresManager: prefsQuery.data.discountRequiresManager,
                discountManagerThresholdPercent: prefsQuery.data.discountManagerThresholdPercent,
                tipEnabled: prefsQuery.data.tipEnabled,
                tipAttribution: prefsQuery.data.tipAttribution,
            }
            : undefined,
    });
    const inventoryForm = useForm({
        resolver: zodResolver(inventorySchema),
        values: prefsQuery.data ? { inventoryEnabled: prefsQuery.data.inventoryEnabled } : undefined,
    });
    const loyaltyForm = useForm({
        resolver: zodResolver(loyaltySchema),
        values: prefsQuery.data
            ? {
                loyaltyEnabled: prefsQuery.data.loyaltyEnabled,
                loyaltyEarnRate: prefsQuery.data.loyaltyEarnRate ?? undefined,
                loyaltyRedeemRate: prefsQuery.data.loyaltyRedeemRate ?? undefined,
                loyaltyMinRedeem: prefsQuery.data.loyaltyMinRedeem,
            }
            : undefined,
    });
    const reservationsForm = useForm({
        resolver: zodResolver(reservationsSchema),
        values: prefsQuery.data
            ? { defaultReservationSlotMinutes: prefsQuery.data.defaultReservationSlotMinutes }
            : undefined,
    });
    const [loyaltyResetModalOpen, setLoyaltyResetModalOpen] = useState(false);
    const discountOn = billingForm.watch("discountRequiresManager");
    const tipOn = billingForm.watch("tipEnabled");
    const loyaltyOn = loyaltyForm.watch("loyaltyEnabled");
    const loyaltyEarnReg = loyaltyForm.register("loyaltyEarnRate");
    const loyaltyRedeemReg = loyaltyForm.register("loyaltyRedeemRate");
    const loyaltyMinReg = loyaltyForm.register("loyaltyMinRedeem");
    const onLoyaltyRateBlur = () => {
        if (!loyaltyRatesAutoSaveAsOwner)
            return;
        persistLoyaltyRatesIfValid();
    };
    const categoriesForPrint = useQuery({
        queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
        queryFn: async () => {
            const res = await api.get("/menu/categories");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const kotStationOptions = useMemo(() => kitchenStationsFromCategories(categoriesForPrint.data ?? []), [categoriesForPrint.data]);
    const [printSettings, setPrintSettingsState] = useState(() => getPrintSettings());
    useEffect(() => {
        setPrintSettingsState(getPrintSettings());
    }, [outletId]);
    const updatePrintSettings = (patch) => {
        setPrintSettingsState(savePrintSettings(patch));
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to manage preferences." });
    }
    if (prefsQuery.isLoading)
        return _jsx("p", { className: "text-body text-muted", children: "Loading preferences\u2026" });
    if (prefsQuery.isError)
        return _jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(prefsQuery.error) });
    return (_jsxs("div", { className: "space-y-4", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Preferences" }), _jsx(SectionCard, { title: "Ordering", defaultOpen: true, children: _jsxs("form", { className: "space-y-4", onSubmit: orderingForm.handleSubmit((v) => patchSection.mutate({
                        duplicateOrderWindowMinutes: v.duplicateOrderWindowMinutes,
                        enableKot: v.enableKot,
                        receiptFooterText: v.receiptFooterText?.trim() || null,
                    }, {
                        onSuccess: () => {
                            invalidatePrefs();
                            emitToast("Ordering preferences saved.", "info");
                        },
                        onError: (e) => emitToast(getApiErrorMessage(e), "error"),
                    })), children: [_jsx(Input, { label: "Minutes to detect duplicate orders", type: "number", min: 1, max: 60, ...orderingForm.register("duplicateOrderWindowMinutes"), error: orderingForm.formState.errors.duplicateOrderWindowMinutes?.message }), _jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsxs("div", { children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Send orders to kitchen display automatically" }), _jsx("p", { className: "text-label text-muted", children: "KOT enabled" })] }), _jsx(Toggle, { checked: orderingForm.watch("enableKot"), onChange: (n) => {
                                        orderingForm.setValue("enableKot", n);
                                        persistPatch({ enableKot: n }, "Kitchen display (KOT) preference saved.");
                                    }, "aria-label": "KOT enabled", disabled: patchSection.isPending })] }), _jsxs("div", { children: [_jsx("label", { className: "text-label uppercase tracking-wide text-muted", children: "Receipt footer message" }), _jsx("textarea", { className: "mt-1 min-h-[5rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent", ...orderingForm.register("receiptFooterText") })] }), _jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "submit", loading: patchSection.isPending, children: "Save" }) })] }) }), _jsx(SectionCard, { title: "Printing (this device)", defaultOpen: false, children: _jsxs("div", { className: "space-y-4", children: [_jsx("p", { className: "text-body text-muted", children: "Saved only on this device in the browser. Controls automatic KOT printing after \"Send to kitchen\" when KOT is enabled for the outlet." }), _jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsxs("div", { children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Auto-print KOT" }), _jsx("p", { className: "text-label text-muted", children: "Print after sending new items to the kitchen" })] }), _jsx(Toggle, { checked: printSettings.autoPrintKot, onChange: (n) => updatePrintSettings({ autoPrintKot: n }), "aria-label": "Auto-print KOT" })] }), _jsxs("div", { className: "flex items-center justify-between gap-4 opacity-60", children: [_jsxs("div", { children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Auto-print receipt" }), _jsx("p", { className: "text-label text-muted", children: "Coming soon" })] }), _jsx(Toggle, { checked: false, onChange: () => { }, disabled: true, "aria-label": "Auto-print receipt" })] }), _jsxs("div", { children: [_jsx("label", { className: "text-label uppercase tracking-wide text-muted", children: "KOT station filter" }), _jsx("p", { className: "mt-1 text-label text-muted", children: "Only auto-print tickets for this station (leave as \"All\" to print every ticket)." }), _jsxs("select", { className: "mt-2 block w-full max-w-md rounded-lg border border-border bg-card px-3 py-2 text-body text-primary", value: printSettings.kotStationFilter, onChange: (e) => updatePrintSettings({ kotStationFilter: e.target.value }), children: [_jsx("option", { value: "", children: "All stations" }), kotStationOptions.map((s) => (_jsx("option", { value: s, children: s }, s)))] }), categoriesForPrint.isLoading ? (_jsx("p", { className: "mt-1 text-label text-muted", children: "Loading stations from categories\u2026" })) : null] })] }) }), _jsx(SectionCard, { title: "Billing & Discounts", defaultOpen: false, children: _jsxs("form", { className: "space-y-4", onSubmit: billingForm.handleSubmit((v) => patchSection.mutate({
                        receiptFormat: v.receiptFormat,
                        billPrefix: v.billPrefix.trim(),
                        discountRequiresManager: v.discountRequiresManager,
                        discountManagerThresholdPercent: v.discountManagerThresholdPercent,
                        tipEnabled: v.tipEnabled,
                        tipAttribution: v.tipAttribution,
                    }, {
                        onSuccess: () => {
                            invalidatePrefs();
                            emitToast("Billing preferences saved.", "info");
                        },
                        onError: (e) => emitToast(getApiErrorMessage(e), "error"),
                    })), children: [_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label font-medium text-primary", children: "Receipt format" }), _jsx(Segmented, { value: billingForm.watch("receiptFormat"), onChange: (rf) => {
                                        billingForm.setValue("receiptFormat", rf);
                                        persistPatch({ receiptFormat: rf }, "Receipt format saved.");
                                    }, options: [
                                        { value: "print", label: "Print" },
                                        { value: "digital", label: "Digital" },
                                        { value: "both", label: "Both" },
                                    ] })] }), _jsx(Input, { label: "Invoice number prefix \u2014 e.g. INV", ...billingForm.register("billPrefix"), error: billingForm.formState.errors.billPrefix?.message }), _jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Discount requires manager" }), _jsx(Toggle, { checked: billingForm.watch("discountRequiresManager"), onChange: (n) => {
                                        billingForm.setValue("discountRequiresManager", n);
                                        const threshold = billingForm.getValues("discountManagerThresholdPercent");
                                        persistPatch(n ? { discountRequiresManager: true, discountManagerThresholdPercent: threshold } : { discountRequiresManager: false }, "Discount policy saved.");
                                    }, "aria-label": "Discount requires manager", disabled: patchSection.isPending })] }), discountOn ? (_jsx(Input, { label: "Manager authorisation required above (%) discount", type: "number", min: 0, max: 100, step: 0.01, ...billingForm.register("discountManagerThresholdPercent"), error: billingForm.formState.errors.discountManagerThresholdPercent?.message })) : null, _jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Tip enabled" }), _jsx(Toggle, { checked: billingForm.watch("tipEnabled"), onChange: (n) => {
                                        billingForm.setValue("tipEnabled", n);
                                        const attribution = billingForm.getValues("tipAttribution");
                                        persistPatch(n ? { tipEnabled: true, tipAttribution: attribution } : { tipEnabled: false }, "Tip preference saved.");
                                    }, "aria-label": "Tip enabled", disabled: patchSection.isPending })] }), tipOn ? (_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label font-medium text-primary", children: "Tip attribution" }), _jsx(Segmented, { value: billingForm.watch("tipAttribution"), onChange: (t) => {
                                        billingForm.setValue("tipAttribution", t);
                                        persistPatch({ tipAttribution: t }, "Tip attribution saved.");
                                    }, options: [
                                        { value: "pooled", label: "Pooled" },
                                        { value: "staff_attributed", label: "Staff Attributed" },
                                    ] })] })) : null, _jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "submit", loading: patchSection.isPending, children: "Save" }) })] }) }), _jsx(SectionCard, { title: "Inventory", defaultOpen: false, children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Inventory enabled" }), _jsx(Toggle, { checked: inventoryForm.watch("inventoryEnabled"), onChange: (n) => {
                                        inventoryForm.setValue("inventoryEnabled", n);
                                        persistPatch({ inventoryEnabled: n }, n ? "Inventory tracking enabled." : "Inventory tracking disabled.");
                                    }, "aria-label": "Inventory enabled", disabled: patchSection.isPending })] }), inventoryForm.watch("inventoryEnabled") ? (_jsx("p", { className: "rounded-lg border border-border bg-surface/60 px-3 py-2 text-body text-muted", children: "Enabling inventory tracking will deduct stock automatically when orders are completed." })) : null] }) }), _jsx(SectionCard, { title: "Loyalty", defaultOpen: false, children: _jsxs("form", { className: "space-y-4", onSubmit: loyaltyForm.handleSubmit((v) => patchSection.mutate({
                        loyaltyEnabled: v.loyaltyEnabled,
                        loyaltyEarnRate: v.loyaltyEarnRate,
                        loyaltyRedeemRate: v.loyaltyRedeemRate,
                        loyaltyMinRedeem: v.loyaltyMinRedeem,
                    }, {
                        onSuccess: () => {
                            invalidatePrefs();
                            emitToast("Loyalty preferences saved.", "info");
                        },
                        onError: (e) => emitToast(getApiErrorMessage(e), "error"),
                    })), children: [_jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Loyalty enabled" }), _jsx(Toggle, { checked: loyaltyForm.watch("loyaltyEnabled"), onChange: (next) => {
                                        if (!next) {
                                            setLoyaltyResetModalOpen(true);
                                            return;
                                        }
                                        const rest = loyaltyForm.getValues();
                                        const parsed = loyaltySchema.safeParse({ ...rest, loyaltyEnabled: true });
                                        if (!parsed.success) {
                                            const msg = parsed.error.flatten().fieldErrors.loyaltyEarnRate?.[0]
                                                ?? parsed.error.flatten().fieldErrors.loyaltyRedeemRate?.[0]
                                                ?? parsed.error.issues[0]?.message
                                                ?? "Set earn and redeem rates before enabling loyalty.";
                                            emitToast(msg, "error");
                                            return;
                                        }
                                        loyaltyForm.setValue("loyaltyEnabled", true);
                                        patchSection.mutate({
                                            loyaltyEnabled: true,
                                            loyaltyEarnRate: parsed.data.loyaltyEarnRate,
                                            loyaltyRedeemRate: parsed.data.loyaltyRedeemRate,
                                            loyaltyMinRedeem: parsed.data.loyaltyMinRedeem,
                                        }, {
                                            onSuccess: () => {
                                                invalidatePrefs();
                                                emitToast("Loyalty enabled.", "info");
                                            },
                                            onError: (e) => {
                                                loyaltyForm.setValue("loyaltyEnabled", false);
                                                emitToast(getApiErrorMessage(e), "error");
                                            },
                                        });
                                    }, "aria-label": "Loyalty enabled", disabled: patchSection.isPending })] }), loyaltyOn ? (_jsxs("div", { className: "space-y-4", children: [loyaltyRatesAutoSaveAsOwner ? (_jsx("p", { className: "text-label text-muted", children: "Rates save automatically when you leave a field." })) : null, _jsxs("div", { className: "grid gap-4 md:grid-cols-2", children: [_jsx(Input, { label: "Points earned per \u20B91 spent", type: "number", step: "0.0001", ...loyaltyEarnReg, onBlur: (e) => {
                                                void loyaltyEarnReg.onBlur(e);
                                                onLoyaltyRateBlur();
                                            }, error: loyaltyForm.formState.errors.loyaltyEarnRate?.message }), _jsx(Input, { label: "\u20B9 value per point redeemed", type: "number", step: "0.0001", ...loyaltyRedeemReg, onBlur: (e) => {
                                                void loyaltyRedeemReg.onBlur(e);
                                                onLoyaltyRateBlur();
                                            }, error: loyaltyForm.formState.errors.loyaltyRedeemRate?.message }), _jsx(Input, { label: "Minimum points to redeem", type: "number", step: "0.01", className: "md:col-span-2", ...loyaltyMinReg, onBlur: (e) => {
                                                void loyaltyMinReg.onBlur(e);
                                                onLoyaltyRateBlur();
                                            }, error: loyaltyForm.formState.errors.loyaltyMinRedeem?.message })] }), _jsx(LoyaltyTierEditor, { merchantId: merchantId, enabled: loyaltyOn })] })) : null, loyaltyOn && !loyaltyRatesAutoSaveAsOwner ? (_jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "submit", loading: patchSection.isPending, children: "Save rates" }) })) : null] }) }), _jsx(SectionCard, { title: "Reservations", defaultOpen: false, children: _jsxs("form", { className: "space-y-4", onSubmit: reservationsForm.handleSubmit((v) => patchSection.mutate({ defaultReservationSlotMinutes: v.defaultReservationSlotMinutes }, {
                        onSuccess: () => {
                            invalidatePrefs();
                            emitToast("Reservation preferences saved.", "info");
                        },
                        onError: (e) => emitToast(getApiErrorMessage(e), "error"),
                    })), children: [_jsx(Input, { label: "Default reservation duration (minutes)", type: "number", min: 5, max: 1440, ...reservationsForm.register("defaultReservationSlotMinutes"), error: reservationsForm.formState.errors.defaultReservationSlotMinutes?.message }), _jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "submit", loading: patchSection.isPending, children: "Save" }) })] }) }), loyaltyResetModalOpen ? (_jsx(Modal, { open: true, title: "Disable Loyalty Programme?", onClose: () => setLoyaltyResetModalOpen(false), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setLoyaltyResetModalOpen(false), children: "Cancel" }), _jsx(Button, { type: "button", variant: "destructive", loading: patchSection.isPending, onClick: () => {
                                loyaltyForm.setValue("loyaltyEnabled", false);
                                persistPatch({ loyaltyEnabled: false }, "Loyalty disabled — customer points are being reset.");
                                setLoyaltyResetModalOpen(false);
                            }, children: "Disable and Reset Points" })] }), children: _jsx("p", { className: "text-body text-muted", children: "All customer loyalty points will be permanently reset to zero. This cannot be undone. Customers will lose their current points balance." }) })) : null] }));
}
