import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Spinner } from "../../components/ui/Spinner";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { getApiOrigin } from "../../lib/apiRoot";
import { queryKeys } from "../../lib/queryKeys";
import { checkPasswordStrength } from "../../lib/passwordStrength";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
const BUSINESS_TYPES = ["Restaurant", "Cafe", "Bar", "Cloud kitchen", "Retail", "Other"];
const basicSchema = z.object({
    businessName: z.string().min(1, "Required"),
    tradeName: z.string().optional(),
    businessType: z.string().optional(),
    phone: z.string().min(8).max(20).optional().or(z.literal("")),
    gstin: z.string().max(20).optional().or(z.literal("")),
    pan: z.string().max(20).optional().or(z.literal("")),
    outletName: z.string().min(1, "Required"),
    outletPhone: z.string().max(20).optional().or(z.literal("")),
    timezone: z.string().min(2),
    addressLine1: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    postalCode: z.string().optional(),
    managerName: z.string().max(120).optional().or(z.literal("")),
});
const changeEmailSchema = z.object({
    currentPassword: z.string().min(1, "Required"),
    newEmail: z.string().email("Valid email required"),
});
const changePasswordSchema = z
    .object({
    currentPassword: z.string().min(1, "Required"),
    newPassword: z.string().min(8, "At least 8 characters"),
    confirmPassword: z.string().min(1, "Required"),
})
    .refine((v) => v.newPassword === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
});
function timeZoneOptions() {
    try {
        return Intl.supportedValuesOf("timeZone");
    }
    catch {
        return ["Asia/Kolkata", "UTC", "America/New_York", "Europe/London"];
    }
}
function resolveLogoUrl(logoUrl) {
    if (!logoUrl)
        return null;
    if (logoUrl.startsWith("http"))
        return logoUrl;
    const origin = getApiOrigin();
    return `${origin}${logoUrl}`;
}
export function ShopSettingsPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const user = useAuthStore((s) => s.user);
    const merchantId = user?.merchant_id ?? "";
    const isOwner = user?.role === "owner";
    const [tab, setTab] = useState("basic");
    const [outletOpen, setOutletOpen] = useState(false);
    const [emailOpen, setEmailOpen] = useState(false);
    const [passwordOpen, setPasswordOpen] = useState(false);
    const [uploadingLogo, setUploadingLogo] = useState(false);
    const [logoOverride, setLogoOverride] = useState(null);
    const fileInputRef = useRef(null);
    const tzList = useMemo(() => timeZoneOptions(), []);
    const shopQuery = useQuery({
        queryKey: queryKeys.settings.shop.detail(merchantId),
        queryFn: async () => {
            const res = await api.get("/settings/shop");
            return res.data;
        },
        enabled: Boolean(merchantId),
    });
    const accountQuery = useQuery({
        queryKey: ["settings", "account", merchantId],
        queryFn: async () => {
            const res = await api.get("/settings/account");
            return res.data;
        },
        enabled: Boolean(merchantId && isOwner && tab === "account"),
    });
    const [desktopVersion, setDesktopVersion] = useState(null);
    const [desktopApiUrl, setDesktopApiUrl] = useState("");
    useEffect(() => {
        if (typeof window === "undefined" || !window.electron)
            return;
        void window.electron.getAppVersion().then((v) => setDesktopVersion(v));
        void window.electron.getApiUrl().then((url) => {
            const normalized = (url ?? "").trim();
            if (normalized) {
                localStorage.setItem("pos:api-url", normalized);
            }
            setDesktopApiUrl(localStorage.getItem("pos:api-url") ?? normalized);
        });
    }, []);
    const basicForm = useForm({
        resolver: zodResolver(basicSchema),
        values: shopQuery.data
            ? {
                businessName: shopQuery.data.businessName,
                tradeName: shopQuery.data.tradeName ?? "",
                businessType: shopQuery.data.businessType ?? "",
                phone: shopQuery.data.phone ?? "",
                gstin: shopQuery.data.gstin ?? "",
                pan: shopQuery.data.pan ?? "",
                outletName: shopQuery.data.outletName,
                outletPhone: shopQuery.data.outletPhone ?? "",
                timezone: shopQuery.data.timezone,
                addressLine1: shopQuery.data.addressLine1 ?? "",
                city: shopQuery.data.city ?? "",
                state: shopQuery.data.state ?? "",
                postalCode: shopQuery.data.postalCode ?? "",
                managerName: shopQuery.data.managerName ?? "",
            }
            : undefined,
    });
    const patchShop = useMutation({
        mutationFn: async (body) => {
            const res = await api.patch("/settings/shop", body);
            return res.data;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.shop.all });
            emitToast("Shop settings saved.", "info");
        },
    });
    const emailForm = useForm({
        resolver: zodResolver(changeEmailSchema),
        defaultValues: { currentPassword: "", newEmail: "" },
    });
    const passwordForm = useForm({
        resolver: zodResolver(changePasswordSchema),
        defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
    });
    const patchAccount = useMutation({
        mutationFn: async (body) => {
            await api.patch("/settings/account", body);
        },
        onSuccess: (_, vars) => {
            queryClient.invalidateQueries({ queryKey: ["settings", "account", merchantId] });
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.shop.all });
            emitToast(vars.newEmail ? "Email updated." : "Password updated.", "info");
            if (vars.newEmail) {
                emailForm.reset({ currentPassword: "", newEmail: "" });
                setEmailOpen(false);
            }
            else {
                passwordForm.reset({ currentPassword: "", newPassword: "", confirmPassword: "" });
                setPasswordOpen(false);
            }
        },
    });
    const newPwd = passwordForm.watch("newPassword");
    const strength = useMemo(() => checkPasswordStrength(newPwd ?? ""), [newPwd]);
    const onLogoPick = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !isOwner)
            return;
        setUploadingLogo(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await api.post("/settings/shop/logo", fd);
            setLogoOverride(resolveLogoUrl(res.data.logoUrl));
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.shop.all });
            emitToast("Logo updated.", "info");
        }
        catch (err) {
            emitToast(getApiErrorMessage(err), "error");
        }
        finally {
            setUploadingLogo(false);
        }
    };
    const displayLogo = logoOverride ?? resolveLogoUrl(shopQuery.data?.logoUrl ?? null) ?? null;
    const displayName = shopQuery.data?.businessName ?? "Shop";
    return (_jsxs("div", { className: "space-y-6", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Shop" }), _jsxs("div", { className: "flex gap-2 border-b border-border pb-2", children: [_jsx("button", { type: "button", className: `rounded-md px-3 py-1.5 text-body ${tab === "basic" ? "bg-surface font-medium text-accent" : "text-muted hover:text-primary"}`, onClick: () => setTab("basic"), children: "Basic Details" }), isOwner ? (_jsx("button", { type: "button", className: `rounded-md px-3 py-1.5 text-body ${tab === "account" ? "bg-surface font-medium text-accent" : "text-muted hover:text-primary"}`, onClick: () => setTab("account"), children: "Account Details" })) : null] }), tab === "basic" ? (shopQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading\u2026" })) : shopQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(shopQuery.error) })) : (_jsxs("form", { className: "space-y-8", onSubmit: basicForm.handleSubmit((v) => {
                    const body = {
                        businessName: v.businessName.trim(),
                        tradeName: v.tradeName?.trim() || null,
                        businessType: v.businessType?.trim() || null,
                        outletName: v.outletName.trim(),
                        outletPhone: v.outletPhone?.trim() || null,
                        timezone: v.timezone,
                        addressLine1: v.addressLine1?.trim() || null,
                        city: v.city?.trim() || null,
                        state: v.state?.trim() || null,
                        postalCode: v.postalCode?.trim() || null,
                        managerName: v.managerName?.trim() || null,
                    };
                    const phone = v.phone?.trim();
                    if (phone)
                        body.phone = phone;
                    const gstin = v.gstin?.trim();
                    if (gstin)
                        body.gstin = gstin;
                    else
                        body.gstin = null;
                    const pan = v.pan?.trim();
                    if (pan)
                        body.pan = pan;
                    else
                        body.pan = null;
                    patchShop.mutate(body);
                }), children: [_jsxs("div", { className: "flex flex-col items-center gap-2 sm:flex-row sm:items-start sm:gap-8", children: [_jsxs("div", { className: "relative", children: [_jsxs("div", { className: "relative", children: [_jsx(Avatar, { name: displayName, imageUrl: displayLogo, className: "h-24 w-24 text-lg" }), uploadingLogo ? (_jsx("div", { className: "absolute inset-0 flex items-center justify-center rounded-full bg-black/40", children: _jsx(Spinner, { className: "h-8 w-8 text-white" }) })) : null] }), isOwner ? (_jsxs(_Fragment, { children: [_jsx("input", { ref: fileInputRef, type: "file", accept: "image/jpeg,image/png,image/webp", className: "hidden", onChange: onLogoPick }), _jsx("button", { type: "button", "aria-label": "Upload logo", className: "absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card shadow-sm hover:bg-surface", onClick: () => fileInputRef.current?.click(), children: _jsx(Pencil, { className: "h-3.5 w-3.5 text-muted" }) })] })) : null] }), _jsxs("div", { className: "text-center sm:pt-2 sm:text-left", children: [_jsx("p", { className: "text-heading font-semibold text-primary", children: displayName }), _jsx("p", { className: "text-body text-muted", children: shopQuery.data?.businessType?.trim() || "Business type not set" })] })] }), _jsxs("div", { className: "grid gap-4 md:grid-cols-2", children: [_jsx(Input, { label: "Shop Name", ...basicForm.register("businessName"), error: basicForm.formState.errors.businessName?.message }), _jsx(Input, { label: "Trade Name", ...basicForm.register("tradeName"), error: basicForm.formState.errors.tradeName?.message }), _jsxs(Select, { label: "Business Type", ...basicForm.register("businessType"), error: basicForm.formState.errors.businessType?.message, children: [_jsx("option", { value: "", children: "Select\u2026" }), BUSINESS_TYPES.map((b) => (_jsx("option", { value: b, children: b }, b)))] }), _jsx(Input, { label: "Currency Symbol", value: shopQuery.data?.currency ?? "", readOnly: true, disabled: true, hint: "Locked \u2014 contact support to change currency." }), _jsx(Select, { label: "Timezone", className: "md:col-span-2", ...basicForm.register("timezone"), error: basicForm.formState.errors.timezone?.message, children: tzList.map((z) => (_jsx("option", { value: z, children: z }, z))) })] }), _jsxs("div", { className: "space-y-3", children: [_jsx("p", { className: "text-label font-medium text-primary", children: "Address" }), _jsx(Input, { label: "Address Line 1", ...basicForm.register("addressLine1") }), _jsxs("div", { className: "grid gap-4 md:grid-cols-3", children: [_jsx(Input, { label: "City", ...basicForm.register("city") }), _jsx(Input, { label: "State", ...basicForm.register("state") }), _jsx(Input, { label: "Pincode", ...basicForm.register("postalCode") })] })] }), _jsxs("div", { className: "grid gap-4 md:grid-cols-2", children: [_jsx(Input, { label: "GST Number", ...basicForm.register("gstin") }), _jsx(Input, { label: "PAN Number", ...basicForm.register("pan") }), _jsx(Input, { label: "Phone", className: "md:col-span-2", ...basicForm.register("phone") })] }), _jsxs("div", { className: "rounded-xl border border-border bg-surface/40", children: [_jsxs("button", { type: "button", className: "flex w-full items-center gap-2 px-4 py-3 text-left text-body font-medium text-primary", onClick: () => setOutletOpen((o) => !o), children: [outletOpen ? _jsx(ChevronDown, { className: "h-4 w-4" }) : _jsx(ChevronRight, { className: "h-4 w-4" }), "Outlet Settings"] }), outletOpen ? (_jsxs("div", { className: "space-y-4 border-t border-border px-4 py-4", children: [_jsx(Input, { label: "Outlet Name", ...basicForm.register("outletName"), error: basicForm.formState.errors.outletName?.message }), _jsx(Input, { label: "Outlet Phone", ...basicForm.register("outletPhone") }), _jsx(Input, { label: "Manager Name", ...basicForm.register("managerName") })] })) : null] }), _jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "submit", loading: patchShop.isPending, children: "Save Changes" }) }), patchShop.isError ? (_jsx("p", { className: "text-label text-danger", children: getApiErrorMessage(patchShop.error) })) : null] }))) : (_jsx("div", { className: "space-y-6", children: accountQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading account\u2026" })) : accountQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(accountQuery.error) })) : accountQuery.data ? (_jsxs(_Fragment, { children: [_jsxs("dl", { className: "grid gap-3 text-body sm:grid-cols-2", children: [_jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Account email" }), _jsx("dd", { className: "font-medium text-primary", children: accountQuery.data.billingContactEmail })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Plan" }), _jsx("dd", { className: "font-medium text-primary", children: accountQuery.data.planTier })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Created" }), _jsx("dd", { className: "font-medium text-primary", children: new Date(accountQuery.data.createdAt).toLocaleDateString() })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Outlets" }), _jsx("dd", { className: "font-medium text-primary", children: accountQuery.data.totalOutlets })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Staff" }), _jsx("dd", { className: "font-medium text-primary", children: accountQuery.data.totalStaff })] })] }), typeof window !== "undefined" && window.electron?.getAppVersion ? (_jsxs("div", { className: "rounded-xl border border-border bg-surface/40 p-4", children: [_jsx("p", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Application" }), _jsxs("dl", { className: "mt-3 grid gap-2 text-body sm:grid-cols-2", children: [_jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "App version" }), _jsx("dd", { className: "font-medium text-primary", children: desktopVersion ?? "—" })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Server URL" }), _jsx("dd", { className: "break-all font-medium text-primary", children: desktopApiUrl || "—" })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Platform" }), _jsx("dd", { className: "font-medium text-primary", children: window.electron.platform })] })] }), _jsx("button", { type: "button", className: "mt-3 text-body font-medium text-accent underline-offset-2 hover:underline", onClick: async () => {
                                        await window.electron?.saveApiUrl("");
                                        localStorage.removeItem("pos:api-url");
                                        void navigate("/setup");
                                    }, children: "Change Server URL" })] })) : null, _jsxs("div", { className: "rounded-xl border border-border", children: [_jsxs("button", { type: "button", className: "flex w-full items-center gap-2 px-4 py-3 text-left text-body font-medium", onClick: () => setEmailOpen((o) => !o), children: [emailOpen ? _jsx(ChevronDown, { className: "h-4 w-4" }) : _jsx(ChevronRight, { className: "h-4 w-4" }), "Change Email"] }), emailOpen ? (_jsxs("form", { className: "space-y-3 border-t border-border px-4 py-4", onSubmit: emailForm.handleSubmit((v) => patchAccount.mutate({
                                        currentPassword: v.currentPassword,
                                        newEmail: v.newEmail.trim().toLowerCase(),
                                    })), children: [_jsx(Input, { label: "Current Password", type: "password", autoComplete: "current-password", ...emailForm.register("currentPassword"), error: emailForm.formState.errors.currentPassword?.message }), _jsx(Input, { label: "New Email", type: "email", ...emailForm.register("newEmail"), error: emailForm.formState.errors.newEmail?.message }), _jsx(Button, { type: "submit", loading: patchAccount.isPending, children: "Confirm" }), patchAccount.isError ? (_jsx("p", { className: "text-label text-danger", children: getApiErrorMessage(patchAccount.error) })) : null] })) : null] }), _jsxs("div", { className: "rounded-xl border border-border", children: [_jsxs("button", { type: "button", className: "flex w-full items-center gap-2 px-4 py-3 text-left text-body font-medium", onClick: () => setPasswordOpen((o) => !o), children: [passwordOpen ? _jsx(ChevronDown, { className: "h-4 w-4" }) : _jsx(ChevronRight, { className: "h-4 w-4" }), "Change Password"] }), passwordOpen ? (_jsxs("form", { className: "space-y-3 border-t border-border px-4 py-4", onSubmit: passwordForm.handleSubmit((v) => patchAccount.mutate({
                                        currentPassword: v.currentPassword,
                                        newPassword: v.newPassword,
                                    })), children: [_jsx(Input, { label: "Current Password", type: "password", autoComplete: "current-password", ...passwordForm.register("currentPassword"), error: passwordForm.formState.errors.currentPassword?.message }), _jsx(Input, { label: "New Password", type: "password", autoComplete: "new-password", ...passwordForm.register("newPassword"), error: passwordForm.formState.errors.newPassword?.message }), newPwd ? (_jsxs("div", { className: "space-y-1", children: [_jsx("div", { className: "flex h-1.5 overflow-hidden rounded-full bg-border", children: [0, 1, 2, 3].map((i) => (_jsx("div", { className: `h-full flex-1 border-r border-card last:border-0 ${strength.score > i
                                                            ? strength.score <= 1
                                                                ? "bg-red-500"
                                                                : strength.score === 2
                                                                    ? "bg-amber-500"
                                                                    : strength.score === 3
                                                                        ? "bg-lime-500"
                                                                        : "bg-emerald-500"
                                                            : "bg-transparent"}` }, i))) }), _jsxs("p", { className: "text-label text-muted", children: ["Strength: ", _jsx("span", { className: "text-primary", children: strength.label })] })] })) : null, _jsx(Input, { label: "Confirm New Password", type: "password", autoComplete: "new-password", ...passwordForm.register("confirmPassword"), error: passwordForm.formState.errors.confirmPassword?.message }), _jsx(Button, { type: "submit", loading: patchAccount.isPending, children: "Confirm" }), patchAccount.isError ? (_jsx("p", { className: "text-label text-danger", children: getApiErrorMessage(patchAccount.error) })) : null] })) : null] })] })) : null }))] }));
}
