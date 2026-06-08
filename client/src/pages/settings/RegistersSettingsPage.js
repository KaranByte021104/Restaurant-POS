import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { SlideOver } from "../../components/ui/SlideOver";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { downloadShiftReportPdf, shiftReportPdfErrorMessage } from "../../lib/shiftReportPdf";
const nameSchema = z.object({
    register_name: z.string().min(1, "Name is required").max(120),
});
export function RegistersSettingsPage() {
    const queryClient = useQueryClient();
    const [adding, setAdding] = useState(false);
    const [detailId, setDetailId] = useState(null);
    const [deleteId, setDeleteId] = useState(null);
    const [pdfShiftId, setPdfShiftId] = useState(null);
    const registersQuery = useQuery({
        queryKey: queryKeys.settings.registers.list,
        queryFn: async () => {
            const res = await api.get("/settings/registers");
            return res.data;
        },
    });
    const detailQuery = useQuery({
        queryKey: ["settings", "registers", "detail", detailId],
        queryFn: async () => {
            const res = await api.get(`/settings/registers/${detailId}`);
            return res.data;
        },
        enabled: Boolean(detailId),
    });
    const createForm = useForm({
        resolver: zodResolver(nameSchema),
        defaultValues: { register_name: "" },
    });
    const renameForm = useForm({
        resolver: zodResolver(nameSchema),
        defaultValues: { register_name: "" },
    });
    const createMutation = useMutation({
        mutationFn: async (register_name) => {
            await api.post("/settings/registers", { register_name });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
            setAdding(false);
            createForm.reset({ register_name: "" });
        },
    });
    const renameMutation = useMutation({
        mutationFn: async ({ id, register_name }) => {
            await api.patch(`/settings/registers/${id}`, { register_name });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
            queryClient.invalidateQueries({ queryKey: ["settings", "registers", "detail", detailId] });
            if (detailQuery.data?.register) {
                renameForm.reset({ register_name: detailQuery.data.register.name });
            }
        },
    });
    const deleteMutation = useMutation({
        mutationFn: async (id) => {
            await api.delete(`/settings/registers/${id}`);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
            setDeleteId(null);
            setDetailId(null);
        },
    });
    const colTpl = "minmax(0,1.4fr) minmax(0,0.9fr) minmax(0,1.2fr) minmax(0,0.9fr)";
    const selectedRow = (registersQuery.data ?? []).find((r) => r.id === detailId);
    return (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-4", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Registers" }), _jsx(Button, { type: "button", size: "sm", onClick: () => setAdding((v) => !v), children: adding ? "Cancel" : "Add register" })] }), adding ? (_jsxs("form", { className: "flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4", onSubmit: createForm.handleSubmit((v) => createMutation.mutate(v.register_name.trim())), children: [_jsx(Input, { label: "Register name", className: "min-w-[12rem] flex-1", ...createForm.register("register_name"), error: createForm.formState.errors.register_name?.message }), _jsx(Button, { type: "submit", loading: createMutation.isPending, children: "Create" }), createMutation.isError ? (_jsx("span", { className: "text-body text-danger", children: getApiErrorMessage(createMutation.error) })) : null] })) : null, registersQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading registers\u2026" })) : registersQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(registersQuery.error) })) : (_jsxs(Table, { columnTemplate: colTpl, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Register name" }), _jsx(TableCell, { children: "Status" }), _jsx(TableCell, { children: "Shift" }), _jsx(TableCell, {})] }), (registersQuery.data ?? []).map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "font-medium", children: _jsx("button", { type: "button", className: "text-left font-medium text-accent hover:underline", onClick: () => {
                                        setDetailId(r.id);
                                        renameForm.reset({ register_name: r.name });
                                    }, children: r.name }) }), _jsx(TableCell, { children: _jsx(Badge, { variant: r.is_active ? "success" : "neutral", children: r.is_active ? "Active" : "Inactive" }) }), _jsx(TableCell, { children: r.shift_open ? (_jsxs(Badge, { variant: "success", children: ["Open", r.opened_by_staff_name ? ` · ${r.opened_by_staff_name}` : ""] })) : (_jsx(Badge, { variant: "neutral", children: "Closed" })) }), _jsx(TableCell, { children: _jsxs("div", { className: "flex items-center justify-end gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => {
                                                setDetailId(r.id);
                                                renameForm.reset({ register_name: r.name });
                                            }, children: "View" }), _jsx(Button, { type: "button", size: "sm", variant: "ghost", disabled: r.shift_open, onClick: () => {
                                                setDetailId(r.id);
                                                setDeleteId(r.id);
                                                renameForm.reset({ register_name: r.name });
                                            }, children: "Delete" })] }) })] }, r.id)))] })), _jsx(SlideOver, { isOpen: Boolean(detailId), onClose: () => {
                    setDetailId(null);
                    setDeleteId(null);
                }, title: detailQuery.data?.register.name ?? selectedRow?.name ?? "Register", children: detailQuery.isLoading ? (_jsx("p", { className: "text-body text-muted", children: "Loading\u2026" })) : detailQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(detailQuery.error) })) : detailQuery.data ? (_jsxs("div", { className: "space-y-6", children: [_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => renameForm.reset({ register_name: detailQuery.data.register.name }), children: "Edit name" }), _jsx(Button, { type: "button", size: "sm", variant: "ghost", disabled: !detailQuery.data.register.is_active, onClick: () => setDeleteId(detailQuery.data.register.id), children: "Delete" })] }), _jsxs("form", { className: "rounded-lg border border-border bg-surface/40 p-4", onSubmit: renameForm.handleSubmit((v) => renameMutation.mutate({
                                id: detailQuery.data.register.id,
                                register_name: v.register_name.trim(),
                            })), children: [_jsx("p", { className: "mb-2 text-label font-medium text-primary", children: "Rename register" }), _jsxs("div", { className: "flex flex-wrap items-end gap-2", children: [_jsx(Input, { label: "Name", className: "min-w-[12rem] flex-1", ...renameForm.register("register_name"), error: renameForm.formState.errors.register_name?.message }), _jsx(Button, { type: "submit", size: "sm", loading: renameMutation.isPending, children: "Save" })] }), renameMutation.isError ? (_jsx("p", { className: "mt-2 text-label text-danger", children: getApiErrorMessage(renameMutation.error) })) : null] }), _jsxs("div", { children: [_jsx("p", { className: "text-label font-medium text-muted", children: "Shift status" }), _jsx("p", { className: "text-body text-primary", children: selectedRow?.shift_open ? "Shift open" : "No open shift" })] }), detailQuery.data.register.device_identifier ? (_jsxs("div", { children: [_jsx("p", { className: "text-label font-medium text-muted", children: "Device" }), _jsx("p", { className: "font-mono text-body text-primary", children: detailQuery.data.register.device_identifier })] })) : (_jsx("p", { className: "text-body text-muted", children: "No device identifier assigned." })), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label font-medium text-primary", children: "This month" }), _jsxs("p", { className: "text-body text-muted", children: [detailQuery.data.current_month_summary.orders_processed, " orders \u00B7 \u20B9", detailQuery.data.current_month_summary.total_sales.toFixed(2), " sales"] })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-heading font-semibold text-primary", children: "Last 10 shifts" }), _jsx("ul", { className: "space-y-2", children: detailQuery.data.recent_shifts.map((s) => (_jsxs("li", { className: "rounded-lg border border-border bg-card px-3 py-2 text-label text-primary", children: [_jsxs("div", { className: "flex flex-wrap justify-between gap-2", children: [_jsx("span", { children: format(new Date(s.opened_at), "dd MMM yyyy, HH:mm") }), _jsx("span", { className: "text-muted", children: s.staff_name })] }), _jsxs("div", { className: "mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 text-muted", children: [_jsxs("span", { children: ["Open: \u20B9", s.opening_float.toFixed(2)] }), _jsxs("span", { children: ["Close: ", s.closing_float != null ? `₹${s.closing_float.toFixed(2)}` : "—"] }), _jsxs("span", { children: ["Variance: ", s.variance != null ? `₹${s.variance.toFixed(2)}` : "—"] }), _jsxs("span", { children: ["Sales: ", s.sales_total != null ? `₹${s.sales_total.toFixed(2)}` : "—"] }), s.closed_at ? (_jsx(Button, { type: "button", size: "sm", variant: "secondary", className: "ml-auto", loading: pdfShiftId === s.id, onClick: () => {
                                                            setPdfShiftId(s.id);
                                                            void downloadShiftReportPdf(s.id)
                                                                .catch((e) => emitToast(shiftReportPdfErrorMessage(e)))
                                                                .finally(() => setPdfShiftId(null));
                                                        }, children: "PDF report" })) : null] })] }, s.id))) })] }), deleteId === detailQuery.data.register.id ? (_jsxs("div", { className: "rounded-lg border border-border bg-surface/50 p-4", children: [_jsx("p", { className: "mb-2 text-body", children: "Delete this register?" }), selectedRow?.shift_open ? (_jsx("p", { className: "mb-2 text-danger", children: "Close the open shift on this register before deleting." })) : null, _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "destructive", disabled: selectedRow?.shift_open, loading: deleteMutation.isPending, onClick: () => deleteMutation.mutate(detailQuery.data.register.id), children: "Delete" }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setDeleteId(null), children: "Cancel" })] }), deleteMutation.isError ? (_jsx("p", { className: "mt-2 text-label text-danger", children: getApiErrorMessage(deleteMutation.error) })) : null] })) : null] })) : null })] }));
}
