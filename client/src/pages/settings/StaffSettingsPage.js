import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { OWNER_SCOPED_SETTINGS_PERMISSION } from "../../lib/ownerPermissions";
import { queryKeys } from "../../lib/queryKeys";
import { useAuthStore } from "../../stores/auth";
import { useOutletSocket } from "../../providers/SocketProvider";
const staffSchema = z
    .object({
    full_name: z.string().min(2, "Name is required"),
    role: z.enum(["owner", "manager", "cashier", "waiter", "kitchen_staff"]),
    email: z
        .string()
        .optional()
        .refine((v) => !v?.trim() || z.string().email().safeParse(v).success, "Invalid email"),
    phone: z.string().optional(),
    pin: z.string().optional().refine((p) => !p || /^\d{4}$/.test(p), "PIN must be 4 digits"),
    commission_type: z.enum(["none", "percentage", "flat"]),
    commission_value: z.coerce.number().nonnegative().optional(),
})
    .superRefine((data, ctx) => {
    if (data.commission_type !== "none") {
        if (data.commission_value === undefined || Number.isNaN(data.commission_value)) {
            ctx.addIssue({ code: "custom", message: "Enter a commission value", path: ["commission_value"] });
        }
    }
});
const STAFF_ROLES = ["owner", "manager", "cashier", "waiter", "kitchen_staff"];
function normalizeStaffRole(role) {
    return STAFF_ROLES.find((r) => r === role) ?? "cashier";
}
function emptyToUndef(s) {
    const t = s?.trim();
    return t ? t : undefined;
}
function roleBadgeVariant(role) {
    if (role === "manager")
        return "warning";
    if (role === "cashier")
        return "success";
    if (role === "owner")
        return "neutral";
    return "neutral";
}
export function StaffSettingsPage() {
    const queryClient = useQueryClient();
    const canChangeRoles = usePermission(OWNER_SCOPED_SETTINGS_PERMISSION);
    const currentStaffId = useAuthStore((s) => s.user?.staff_id);
    const setUserName = useAuthStore((s) => s.setUserName);
    const [panel, setPanel] = useState("closed");
    const [editingId, setEditingId] = useState(null);
    const [initialRole, setInitialRole] = useState(null);
    const [changePin, setChangePin] = useState(false);
    const [deactivateId, setDeactivateId] = useState(null);
    const staffQuery = useQuery({
        queryKey: queryKeys.settings.staff.list,
        queryFn: async () => {
            const res = await api.get("/settings/staff");
            return res.data;
        },
        /** Shifts also update via socket; keep tab switches fresh. */
        staleTime: 15_000,
    });
    const socket = useOutletSocket();
    useEffect(() => {
        if (!socket)
            return;
        const bump = () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
        };
        socket.on("SHIFT_OPENED", bump);
        socket.on("SHIFT_CLOSED", bump);
        socket.on("TIME_CLOCK_IN", bump);
        socket.on("TIME_CLOCK_OUT", bump);
        return () => {
            socket.off("SHIFT_OPENED", bump);
            socket.off("SHIFT_CLOSED", bump);
            socket.off("TIME_CLOCK_IN", bump);
            socket.off("TIME_CLOCK_OUT", bump);
        };
    }, [socket, queryClient]);
    const form = useForm({
        resolver: zodResolver(staffSchema),
        defaultValues: {
            full_name: "",
            role: "cashier",
            email: "",
            phone: "",
            pin: "",
            commission_type: "none",
            commission_value: undefined,
        },
    });
    const watchedRole = useWatch({ control: form.control, name: "role" });
    const watchedCommissionType = useWatch({ control: form.control, name: "commission_type" });
    const managerWarning = panel === "edit" &&
        initialRole &&
        (watchedRole === "manager" || initialRole === "manager") &&
        watchedRole !== initialRole;
    const openCreate = () => {
        setPanel("create");
        setEditingId(null);
        setInitialRole(null);
        setChangePin(true);
        form.reset({
            full_name: "",
            role: "cashier",
            email: "",
            phone: "",
            pin: "",
            commission_type: "none",
            commission_value: undefined,
        });
    };
    const openEdit = (row) => {
        setPanel("edit");
        setEditingId(row.id);
        setInitialRole(row.role);
        setChangePin(false);
        form.reset({
            full_name: row.fullName,
            role: normalizeStaffRole(row.role),
            email: row.email ?? "",
            phone: row.phone ?? "",
            pin: "",
            commission_type: row.commission_type === "percentage" || row.commission_type === "flat"
                ? row.commission_type
                : "none",
            commission_value: row.commission_value ?? undefined,
        });
    };
    const createMutation = useMutation({
        mutationFn: async (body) => {
            await api.post("/settings/staff", body);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
            setPanel("closed");
        },
    });
    const updateMutation = useMutation({
        mutationFn: async ({ id, body }) => {
            await api.patch(`/settings/staff/${id}`, body);
        },
        onSuccess: (_data, vars) => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
            if (currentStaffId && vars.id === currentStaffId) {
                const nextName = form.getValues("full_name").trim();
                if (nextName)
                    setUserName(nextName);
            }
            setPanel("closed");
        },
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/settings/staff/${id}`);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
            setDeactivateId(null);
        },
    });
    const onSubmit = form.handleSubmit((values) => {
        const base = {
            full_name: values.full_name.trim(),
            email: emptyToUndef(values.email),
            phone: emptyToUndef(values.phone),
        };
        const editingOwner = panel === "edit" && initialRole === "owner";
        if ((panel === "create" || canChangeRoles) && !editingOwner) {
            base.role = values.role;
        }
        if (values.commission_type !== "none") {
            base.commission_type = values.commission_type;
            base.commission_value = values.commission_value;
        }
        if (panel === "create" && values.pin) {
            base.pin = values.pin;
        }
        if (panel === "edit" && editingId) {
            if (changePin && values.pin) {
                base.pin = values.pin;
            }
            updateMutation.mutate({ id: editingId, body: base });
        }
        else if (panel === "create") {
            createMutation.mutate(base);
        }
    });
    const busy = createMutation.isPending || updateMutation.isPending;
    const colTpl = "minmax(0,1.8fr) minmax(0,0.85fr) minmax(0,0.65fr) minmax(0,0.75fr) minmax(0,0.95fr) minmax(0,1.15fr) minmax(0,1.15fr) minmax(0,1fr)";
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-4", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Staff" }), _jsx(Button, { type: "button", size: "sm", onClick: openCreate, children: "Add staff" })] }), staffQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading staff\u2026" })) : staffQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(staffQuery.error) })) : (_jsxs(Table, { columnTemplate: colTpl, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Name" }), _jsx(TableCell, { children: "Role" }), _jsx(TableCell, { children: "PIN" }), _jsx(TableCell, { title: "Status is based on current clock-in/out state", children: "Status" }), _jsx(TableCell, { title: "When this person last opened a register shift on the POS (not the same as account status)", children: "Last shift opened" }), _jsx(TableCell, { title: "Personal time clock: clock in/out from the top bar", children: "Staff time clock" }), _jsx(TableCell, { children: "Actions" })] }), (staffQuery.data ?? []).map((s) => (_jsxs(TableRow, { onClick: () => openEdit(s), children: [_jsx(TableCell, { children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Avatar, { name: s.fullName }), _jsx("span", { className: "font-medium", children: s.fullName })] }) }), _jsx(TableCell, { children: _jsx(Badge, { variant: roleBadgeVariant(s.role), className: "capitalize", children: s.role.replace("_", " ") }) }), _jsx(TableCell, { children: s.hasPin ? "Yes" : "No" }), _jsx(TableCell, { children: _jsx(Badge, { variant: s.isActive && Boolean(s.clocked_in_since) ? "success" : "neutral", title: "Status reflects current time-clock state", children: s.isActive && s.clocked_in_since ? "Active" : "Inactive" }) }), _jsx(TableCell, { className: "text-muted", children: s.last_shift_opened_at ? (format(new Date(s.last_shift_opened_at), "MMM d, yyyy HH:mm")) : (_jsx("span", { title: "No register shift has been opened while signed in as this team member yet", children: "Never" })) }), _jsx(TableCell, { className: "align-top", children: _jsxs("div", { className: "flex flex-col gap-1", children: [s.clocked_in_since ? (_jsxs("div", { children: [_jsx(Badge, { variant: "success", children: "On clock" }), _jsxs("span", { className: "mt-0.5 block text-label text-muted", children: ["since ", format(new Date(s.clocked_in_since), "MMM d, HH:mm")] })] })) : (_jsx("span", { className: "text-label text-muted", children: "Off clock" })), _jsxs("span", { className: "text-label text-muted", children: ["Last in:", " ", s.last_clock_in_at
                                                    ? format(new Date(s.last_clock_in_at), "MMM d, yyyy HH:mm")
                                                    : "Never"] })] }) }), _jsxs(TableCell, { children: [_jsxs("div", { className: "flex flex-wrap gap-2", onClick: (e) => e.stopPropagation(), children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => openEdit(s), children: "Edit" }), _jsx(Button, { type: "button", size: "sm", variant: "ghost", disabled: !s.isActive, onClick: () => setDeactivateId(s.id), children: "Deactivate" })] }), deactivateId === s.id ? (_jsxs("div", { className: "mt-2 rounded-lg border border-border bg-surface/50 p-2 text-body", children: [_jsx("p", { className: "mb-2", children: "Deactivate this team member?" }), _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "destructive", loading: deleteMutation.isPending, onClick: () => deleteMutation.mutate(s.id), children: "Confirm" }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setDeactivateId(null), children: "Cancel" })] }), deleteMutation.isError ? (_jsx("p", { className: "mt-2 text-label text-danger", children: getApiErrorMessage(deleteMutation.error) })) : null] })) : null] })] }, s.id)))] })), panel !== "closed" ? (_jsxs(Card, { className: "p-6", children: [_jsx("h2", { className: "mb-4 text-heading font-semibold text-primary", children: panel === "create" ? "Add staff" : "Edit staff" }), managerWarning ? (_jsx("p", { className: "mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-body text-primary", children: "You are changing a manager assignment. This affects who can access sensitive actions across the outlet." })) : null, _jsxs("form", { className: "grid gap-4 md:grid-cols-2", onSubmit: onSubmit, children: [_jsx(Input, { label: "Full name", ...form.register("full_name"), error: form.formState.errors.full_name?.message }), panel === "create" || (canChangeRoles && initialRole !== "owner") ? (_jsxs(Select, { label: "Role", ...form.register("role"), error: form.formState.errors.role?.message, children: [_jsx("option", { value: "cashier", children: "Cashier" }), _jsx("option", { value: "waiter", children: "Waiter" }), _jsx("option", { value: "kitchen_staff", children: "Kitchen staff" }), _jsx("option", { value: "manager", children: "Manager" })] })) : (_jsxs("div", { children: [_jsx("p", { className: "text-label uppercase tracking-wide text-muted", children: "Role" }), _jsx("p", { className: "mt-1 text-body capitalize text-primary", children: watchedRole?.replace("_", " ") })] })), _jsx(Input, { label: "Email (optional)", ...form.register("email"), error: form.formState.errors.email?.message }), _jsx(Input, { label: "Phone (optional)", ...form.register("phone"), error: form.formState.errors.phone?.message }), panel === "edit" ? (_jsxs("div", { className: "md:col-span-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setChangePin((c) => !c), children: changePin ? "Cancel PIN change" : "Change PIN" }), changePin ? (_jsx(Input, { className: "mt-2 max-w-xs", label: "New PIN", type: "password", autoComplete: "new-password", placeholder: "\u2022\u2022\u2022\u2022", ...form.register("pin"), error: form.formState.errors.pin?.message })) : (_jsx("p", { className: "mt-2 text-body text-muted", children: "PIN: \u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" }))] })) : (_jsx(Input, { className: "md:col-span-2 max-w-xs", label: "PIN (optional)", type: "password", autoComplete: "new-password", ...form.register("pin"), error: form.formState.errors.pin?.message })), _jsxs(Select, { label: "Commission type", ...form.register("commission_type"), error: form.formState.errors.commission_type?.message, children: [_jsx("option", { value: "none", children: "None" }), _jsx("option", { value: "percentage", children: "Percentage" }), _jsx("option", { value: "flat", children: "Flat" })] }), watchedCommissionType !== "none" ? (_jsx(Input, { label: "Commission value", type: "number", step: "any", ...form.register("commission_value"), error: form.formState.errors.commission_value?.message })) : null, _jsxs("div", { className: "md:col-span-2 flex flex-wrap gap-2", children: [_jsx(Button, { type: "submit", loading: busy, children: "Save" }), _jsx(Button, { type: "button", variant: "secondary", onClick: () => setPanel("closed"), children: "Cancel" }), createMutation.isError ? (_jsx("span", { className: "text-body text-danger", children: getApiErrorMessage(createMutation.error) })) : null, updateMutation.isError ? (_jsx("span", { className: "text-body text-danger", children: getApiErrorMessage(updateMutation.error) })) : null] })] })] })) : null] }));
}
