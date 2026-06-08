import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { buildDefaultWeek, mergeHoursWithWeek, OperatingHoursGrid, } from "../../components/settings/OperatingHoursGrid";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { emitToast } from "../../lib/toastBus";
import { OWNER_SCOPED_SETTINGS_PERMISSION } from "../../lib/ownerPermissions";
import { queryKeys } from "../../lib/queryKeys";
import { COMMON_TIMEZONES } from "../../lib/timezones";
import { cn } from "../../lib/cn";
const outletFormSchema = z.object({
    name: z.string().min(2, "Name is required"),
    address_line1: z.string().optional(),
    address_line2: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    postal_code: z.string().optional(),
    gstin: z
        .string()
        .optional()
        .refine((v) => !v?.trim() || (v.trim().length >= 8 && v.trim().length <= 20), {
        message: "GSTIN must be 8–20 characters when provided",
    }),
    phone: z.string().max(20).optional(),
    timezone: z.string().min(2, "Timezone is required"),
});
function emptyToUndef(s) {
    const t = s?.trim();
    return t ? t : undefined;
}
export function OutletsSettingsPage() {
    const queryClient = useQueryClient();
    const canOwnerOutlet = usePermission(OWNER_SCOPED_SETTINGS_PERMISSION);
    const [panelMode, setPanelMode] = useState("closed");
    const [editingId, setEditingId] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [hoursOutletId, setHoursOutletId] = useState(null);
    const [hoursDraft, setHoursDraft] = useState(() => buildDefaultWeek());
    const [kitchenPinDraft, setKitchenPinDraft] = useState("");
    const [clearKitchenPin, setClearKitchenPin] = useState(false);
    const outletsQuery = useQuery({
        queryKey: queryKeys.settings.outlets.all,
        queryFn: async () => {
            const res = await api.get("/settings/outlets");
            return res.data;
        },
    });
    const hoursQuery = useQuery({
        queryKey: queryKeys.settings.outlets.hours(hoursOutletId ?? "__none__"),
        queryFn: async () => {
            if (!hoursOutletId)
                return [];
            const res = await api.get(`/settings/outlets/${hoursOutletId}/hours`);
            return res.data;
        },
        enabled: Boolean(hoursOutletId),
    });
    useEffect(() => {
        if (hoursOutletId && hoursQuery.data) {
            setHoursDraft(mergeHoursWithWeek(hoursQuery.data));
        }
    }, [hoursOutletId, hoursQuery.data]);
    const outletDetailQuery = useQuery({
        queryKey: queryKeys.settings.outlets.detail(editingId ?? "__none__"),
        queryFn: async () => {
            const res = await api.get(`/settings/outlets/${editingId}`);
            return res.data;
        },
        enabled: Boolean(editingId) && panelMode === "edit",
    });
    useEffect(() => {
        if (panelMode === "edit" && editingId) {
            setKitchenPinDraft("");
            setClearKitchenPin(false);
        }
    }, [panelMode, editingId]);
    const form = useForm({
        resolver: zodResolver(outletFormSchema),
        defaultValues: {
            name: "",
            address_line1: "",
            address_line2: "",
            city: "",
            state: "",
            postal_code: "",
            gstin: "",
            phone: "",
            timezone: "Asia/Kolkata",
        },
    });
    const openCreate = () => {
        setPanelMode("create");
        setEditingId(null);
        form.reset({
            name: "",
            address_line1: "",
            address_line2: "",
            city: "",
            state: "",
            postal_code: "",
            gstin: "",
            phone: "",
            timezone: "Asia/Kolkata",
        });
    };
    const openEdit = (o) => {
        setPanelMode("edit");
        setEditingId(o.id);
        form.reset({
            name: o.name,
            address_line1: o.address_line1 ?? "",
            address_line2: o.address_line2 ?? "",
            city: o.city ?? "",
            state: o.state ?? "",
            postal_code: o.postal_code ?? "",
            gstin: o.gstin ?? "",
            phone: o.phone ?? "",
            timezone: o.timezone,
        });
    };
    const createMutation = useMutation({
        mutationFn: async (body) => {
            await api.post("/settings/outlets", body);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
            setPanelMode("closed");
        },
    });
    const updateMutation = useMutation({
        mutationFn: async ({ id, body }) => {
            await api.patch(`/settings/outlets/${id}`, body);
        },
        onSuccess: (_, { id }) => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.detail(id) });
            setPanelMode("closed");
        },
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/settings/outlets/${id}`);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
            setDeleteTarget(null);
        },
    });
    const hoursMutation = useMutation({
        mutationFn: async ({ id, days }) => {
            await api.put(`/settings/outlets/${id}/hours`, { days });
        },
        onSuccess: (_, v) => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.hours(v.id) });
        },
    });
    const onSubmit = form.handleSubmit((values) => {
        if (panelMode === "edit" && editingId) {
            const digits = kitchenPinDraft.replace(/\D/g, "").slice(0, 4);
            if (!clearKitchenPin && digits.length > 0 && digits.length < 4) {
                emitToast("Kitchen PIN must be exactly 4 digits, or leave the field empty to keep the current PIN.", "info");
                return;
            }
        }
        const body = {
            name: values.name.trim(),
            timezone: values.timezone,
            address_line1: emptyToUndef(values.address_line1),
            address_line2: emptyToUndef(values.address_line2),
            city: emptyToUndef(values.city),
            state: emptyToUndef(values.state),
            postal_code: emptyToUndef(values.postal_code),
            gstin: emptyToUndef(values.gstin),
            phone: emptyToUndef(values.phone),
        };
        if (panelMode === "edit" && editingId) {
            if (clearKitchenPin) {
                body.kitchen_pin = "";
            }
            else {
                const digits = kitchenPinDraft.replace(/\D/g, "").slice(0, 4);
                if (digits.length === 4) {
                    body.kitchen_pin = digits;
                }
            }
        }
        if (panelMode === "create") {
            createMutation.mutate(body);
        }
        else if (panelMode === "edit" && editingId) {
            updateMutation.mutate({ id: editingId, body });
        }
    });
    const busy = createMutation.isPending || updateMutation.isPending;
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex items-center justify-between gap-4", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Outlets" }), canOwnerOutlet ? (_jsxs(Button, { type: "button", size: "sm", onClick: openCreate, children: [_jsx(Plus, { className: "h-4 w-4", strokeWidth: 1.75 }), "Add outlet"] })) : null] }), outletsQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading outlets\u2026" })) : outletsQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(outletsQuery.error) })) : (_jsx("div", { className: "grid gap-4 md:grid-cols-2", children: (outletsQuery.data ?? []).map((o) => (_jsxs(Card, { className: "relative p-5", children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsxs("div", { children: [_jsx("h2", { className: "text-heading font-semibold text-primary", children: o.name }), _jsx("p", { className: "mt-1 text-body text-muted", children: o.city ?? "—" })] }), _jsxs("div", { className: "flex shrink-0 gap-1", children: [_jsx("button", { type: "button", className: "rounded-md p-1.5 text-muted hover:bg-surface hover:text-primary", title: "Edit outlet", onClick: () => openEdit(o), children: _jsx(Pencil, { className: "h-4 w-4", strokeWidth: 1.75 }) }), canOwnerOutlet ? (_jsx("button", { type: "button", className: "rounded-md p-1.5 text-muted hover:bg-surface hover:text-danger", title: "Delete outlet", onClick: () => setDeleteTarget(o.id), children: _jsx(Trash2, { className: "h-4 w-4", strokeWidth: 1.75 }) })) : null] })] }), _jsxs("div", { className: "mt-3 flex flex-wrap gap-2", children: [_jsxs(Badge, { variant: "neutral", children: [o.active_register_count, " registers"] }), _jsxs(Badge, { variant: o.has_open_shift ? "success" : "neutral", children: ["Shift ", o.has_open_shift ? "open" : "closed"] })] }), _jsx("button", { type: "button", className: cn("mt-4 text-label font-medium text-accent hover:underline", hoursOutletId === o.id ? "underline" : ""), onClick: () => {
                                setHoursOutletId((cur) => (cur === o.id ? null : o.id));
                                if (hoursOutletId !== o.id)
                                    setHoursDraft(buildDefaultWeek());
                            }, children: hoursOutletId === o.id ? "Hide hours" : "Hours" }), hoursOutletId === o.id ? (_jsx("div", { className: "mt-4 border-t border-border pt-4", children: hoursQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading hours\u2026" })) : (_jsx(OperatingHoursGrid, { value: hoursDraft, onChange: setHoursDraft, saving: hoursMutation.isPending, onSave: () => hoursMutation.mutate({ id: o.id, days: hoursDraft }) })) })) : null, deleteTarget === o.id ? (_jsxs("div", { className: "mt-4 flex flex-col gap-2 rounded-lg border border-danger/30 bg-danger/5 p-3 text-body text-primary", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { children: "Delete this outlet?" }), _jsx(Button, { type: "button", size: "sm", variant: "destructive", loading: deleteMutation.isPending, onClick: () => deleteMutation.mutate(o.id), children: "Confirm delete" }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setDeleteTarget(null), children: "Cancel" })] }), deleteMutation.isError ? (_jsx("span", { className: "text-label text-danger", children: getApiErrorMessage(deleteMutation.error) })) : null] })) : null] }, o.id))) })), panelMode !== "closed" ? (_jsxs(Card, { className: "p-6", children: [_jsx("h2", { className: "mb-4 text-heading font-semibold text-primary", children: panelMode === "create" ? "Add outlet" : "Edit outlet" }), _jsxs("form", { className: "grid gap-4 md:grid-cols-2", onSubmit: onSubmit, children: [_jsx(Input, { label: "Name", ...form.register("name"), error: form.formState.errors.name?.message }), _jsx(Input, { label: "Phone", ...form.register("phone"), error: form.formState.errors.phone?.message }), _jsx(Input, { label: "Address", ...form.register("address_line1"), error: form.formState.errors.address_line1?.message }), _jsx(Input, { label: "Address line 2", ...form.register("address_line2"), error: form.formState.errors.address_line2?.message }), _jsx(Input, { label: "City", ...form.register("city"), error: form.formState.errors.city?.message }), _jsx(Input, { label: "State", ...form.register("state"), error: form.formState.errors.state?.message }), _jsx(Input, { label: "Pincode", ...form.register("postal_code"), error: form.formState.errors.postal_code?.message }), _jsx(Input, { label: "GSTIN", ...form.register("gstin"), error: form.formState.errors.gstin?.message }), _jsx(Select, { label: "Timezone", ...form.register("timezone"), error: form.formState.errors.timezone?.message, children: COMMON_TIMEZONES.map((tz) => (_jsx("option", { value: tz, children: tz }, tz))) }), panelMode === "edit" && editingId ? (_jsxs("div", { className: "md:col-span-2 space-y-3 rounded-lg border border-border bg-surface/60 p-4", children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Kitchen display" }), _jsxs("p", { className: "text-label text-muted", children: ["4-digit PIN for ", _jsx("span", { className: "font-mono text-primary", children: "/kitchen" }), ". It is saved as a secure hash\u2014enter a new code here to set or change it.", outletDetailQuery.data?.preferences?.kitchen_pin_configured
                                                ? " A PIN is already set for this outlet."
                                                : " No PIN is set yet; kitchen login will fail until you add one."] }), _jsxs("label", { className: "flex cursor-pointer items-start gap-2 text-body text-primary", children: [_jsx("input", { type: "checkbox", className: "mt-1", checked: clearKitchenPin, onChange: (e) => {
                                                    setClearKitchenPin(e.target.checked);
                                                    if (e.target.checked)
                                                        setKitchenPinDraft("");
                                                } }), _jsx("span", { children: "Remove kitchen PIN (disables kitchen display sign-in for this outlet)" })] }), _jsx(Input, { label: "New kitchen PIN (optional)", inputMode: "numeric", autoComplete: "off", maxLength: 4, placeholder: "e.g. 1234", disabled: clearKitchenPin, value: kitchenPinDraft, onChange: (e) => setKitchenPinDraft(e.target.value.replace(/\D/g, "").slice(0, 4)) })] })) : null, _jsxs("div", { className: "md:col-span-2 flex flex-wrap gap-2", children: [_jsx(Button, { type: "submit", loading: busy, children: "Save" }), _jsx(Button, { type: "button", variant: "secondary", onClick: () => setPanelMode("closed"), children: "Cancel" }), createMutation.isError ? (_jsx("span", { className: "text-body text-danger", children: getApiErrorMessage(createMutation.error) })) : null, updateMutation.isError ? (_jsx("span", { className: "text-body text-danger", children: getApiErrorMessage(updateMutation.error) })) : null] })] })] })) : null] }));
}
