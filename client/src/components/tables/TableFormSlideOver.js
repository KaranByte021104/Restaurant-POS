import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "../ui/Button";
import { Divider } from "../ui/Divider";
import { Input } from "../ui/Input";
import { SlideOver } from "../ui/SlideOver";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
const formSchema = z.object({
    tableName: z.string().min(1, "Name is required"),
    section: z.string().optional(),
    capacity: z.coerce.number().int().positive(),
    shape: z.enum(["rectangle", "circle"]),
    posX: z.coerce.number(),
    posY: z.coerce.number(),
});
export function TableFormSlideOver({ isOpen, onClose, outletId, editing, sectionSuggestions }) {
    const queryClient = useQueryClient();
    const form = useForm({
        resolver: zodResolver(formSchema),
        defaultValues: {
            tableName: "",
            section: "",
            capacity: 4,
            shape: "rectangle",
            posX: 0,
            posY: 0,
        },
    });
    useEffect(() => {
        if (!isOpen)
            return;
        if (editing) {
            form.reset({
                tableName: editing.tableName,
                section: editing.section ?? "",
                capacity: editing.capacity,
                shape: editing.shape,
                posX: editing.posX,
                posY: editing.posY,
            });
        }
        else {
            form.reset({
                tableName: "",
                section: "",
                capacity: 4,
                shape: "rectangle",
                posX: 0,
                posY: 0,
            });
        }
    }, [isOpen, editing, form]);
    const createMut = useMutation({
        mutationFn: async (v) => {
            await api.post("/tables", {
                tableName: v.tableName.trim(),
                section: v.section?.trim() || null,
                capacity: v.capacity,
                shape: v.shape,
                posX: v.posX,
                posY: v.posY,
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
            onClose();
        },
        onError: (e) => form.setError("root", { message: getApiErrorMessage(e) }),
    });
    const patchMut = useMutation({
        mutationFn: async (v) => {
            if (!editing)
                return;
            await api.patch(`/tables/${editing.id}`, {
                tableName: v.tableName.trim(),
                section: v.section?.trim() || null,
                capacity: v.capacity,
                shape: v.shape,
                posX: v.posX,
                posY: v.posY,
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
            onClose();
        },
        onError: (e) => form.setError("root", { message: getApiErrorMessage(e) }),
    });
    const onSubmit = form.handleSubmit((v) => {
        form.clearErrors("root");
        if (editing)
            patchMut.mutate(v);
        else
            createMut.mutate(v);
    });
    const pending = createMut.isPending || patchMut.isPending;
    const datalistId = "table-section-suggestions";
    return (_jsx(SlideOver, { isOpen: isOpen, onClose: onClose, title: editing ? "Edit table" : "Add table", children: _jsxs("form", { className: "max-w-lg space-y-4", onSubmit: onSubmit, children: [form.formState.errors.root ? (_jsx("p", { className: "text-body text-danger", children: form.formState.errors.root.message })) : null, _jsx(Input, { label: "Table name", ...form.register("tableName"), error: form.formState.errors.tableName?.message }), _jsxs("div", { children: [_jsx("label", { className: "text-label uppercase tracking-wide text-muted", htmlFor: "section", children: "Section" }), _jsx("input", { id: "section", list: datalistId, className: "mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent", ...form.register("section") }), _jsx("datalist", { id: datalistId, children: sectionSuggestions.map((s) => (_jsx("option", { value: s }, s))) })] }), _jsx(Input, { label: "Capacity", type: "number", min: 1, ...form.register("capacity"), error: form.formState.errors.capacity?.message }), _jsxs("div", { children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Shape" }), _jsx("div", { className: "mt-2 inline-flex rounded-lg border border-border p-0.5", children: ["rectangle", "circle"].map((s) => (_jsx("button", { type: "button", onClick: () => form.setValue("shape", s), className: `rounded-md px-3 py-1.5 text-body capitalize ${form.watch("shape") === s ? "bg-accent text-white" : "text-muted"}`, children: s }, s))) })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Input, { label: "Position X", type: "number", step: "0.01", ...form.register("posX"), error: form.formState.errors.posX?.message }), _jsx(Input, { label: "Position Y", type: "number", step: "0.01", ...form.register("posY"), error: form.formState.errors.posY?.message })] }), _jsx(Divider, {}), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancel" }), _jsx(Button, { type: "submit", loading: pending, children: "Save" })] })] }) }));
}
