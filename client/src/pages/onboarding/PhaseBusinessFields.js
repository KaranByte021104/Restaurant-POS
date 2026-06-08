import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { FileField } from "../../components/ui/FileField";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
const schema = z.object({
    business_type: z.string().min(2),
    pan: z.string().min(8).max(20).optional().or(z.literal("")),
    gstin: z.string().min(8).max(20).optional().or(z.literal("")),
    logo_url: z.string().url().optional().or(z.literal("")),
});
const businessTypes = [
    { value: "Sole Proprietorship", label: "Sole Proprietorship" },
    { value: "Partnership", label: "Partnership" },
    { value: "Private Ltd", label: "Private Ltd" },
    { value: "LLP", label: "LLP" },
];
export function PhaseBusinessFields({ loading, errorMessage, onBack, onSubmit, }) {
    const [preview, setPreview] = useState(null);
    const { register, handleSubmit, setValue, formState: { errors }, } = useForm({ resolver: zodResolver(schema), mode: "onBlur" });
    return (_jsxs("form", { className: "flex flex-col gap-4", onSubmit: handleSubmit((data) => {
            const payload = { business_type: data.business_type };
            if (data.pan)
                payload.pan = data.pan;
            if (data.gstin)
                payload.gstin = data.gstin;
            if (data.logo_url)
                payload.logo_url = data.logo_url;
            onSubmit(payload);
        }), children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Business details" }), _jsxs(Select, { label: "Business type", ...register("business_type"), error: errors.business_type?.message, children: [_jsx("option", { value: "", children: "Select\u2026" }), businessTypes.map((b) => (_jsx("option", { value: b.value, children: b.label }, b.value)))] }), _jsx(Input, { label: "PAN number (optional)", ...register("pan"), error: errors.pan?.message }), _jsx(Input, { label: "Merchant GST (optional)", ...register("gstin"), error: errors.gstin?.message }), _jsx(FileField, { label: "Logo", hint: "Preview only this sprint \u2014 upload wiring comes later.", error: errors.logo_url?.message, onFile: (file) => {
                    if (!file) {
                        setPreview(null);
                        setValue("logo_url", "");
                        return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                        const url = String(reader.result ?? "");
                        setPreview(url);
                        setValue("logo_url", url, { shouldValidate: true });
                    };
                    reader.readAsDataURL(file);
                } }), preview ? (_jsx("img", { src: preview, alt: "Logo preview", className: "h-16 w-16 rounded-lg border border-border object-cover" })) : null, errorMessage ? _jsx("p", { className: "text-body text-danger", children: errorMessage }) : null, _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", className: "flex-1", onClick: onBack, disabled: loading, children: "Back" }), _jsx(Button, { type: "submit", className: "flex-1", loading: loading, children: "Finish" })] })] }));
}
