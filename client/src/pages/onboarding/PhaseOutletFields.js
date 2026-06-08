import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
const schema = z.object({
    outlet_name: z.string().min(2),
    address_line1: z.string().min(2),
    city: z.string().min(2),
    state: z.string().min(2),
    pincode: z.string().min(3),
    gstin: z.string().min(8).max(20).optional().or(z.literal("")),
    outlet_phone: z.string().min(8).max(20),
    timezone: z.string().min(2),
});
const timezones = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York"];
export function PhaseOutletFields({ loading, errorMessage, onBack, onSubmit, }) {
    const { register, handleSubmit, formState: { errors }, } = useForm({
        resolver: zodResolver(schema),
        mode: "onBlur",
        defaultValues: { timezone: "Asia/Kolkata" },
    });
    return (_jsxs("form", { className: "flex flex-col gap-4", onSubmit: handleSubmit((data) => {
            const payload = { ...data };
            if (!payload.gstin)
                delete payload.gstin;
            onSubmit(payload);
        }), children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Your outlet" }), _jsx(Input, { label: "Outlet name", ...register("outlet_name"), error: errors.outlet_name?.message }), _jsx(Input, { label: "Address line 1", ...register("address_line1"), error: errors.address_line1?.message }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Input, { label: "City", ...register("city"), error: errors.city?.message }), _jsx(Input, { label: "State", ...register("state"), error: errors.state?.message })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Input, { label: "Pincode", ...register("pincode"), error: errors.pincode?.message }), _jsx(Input, { label: "Outlet phone", ...register("outlet_phone"), error: errors.outlet_phone?.message })] }), _jsx(Input, { label: "GST number (optional)", ...register("gstin"), error: errors.gstin?.message }), _jsx(Select, { label: "Timezone", ...register("timezone"), error: errors.timezone?.message, children: timezones.map((tz) => (_jsx("option", { value: tz, children: tz }, tz))) }), errorMessage ? _jsx("p", { className: "text-body text-danger", children: errorMessage }) : null, _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", className: "flex-1", onClick: onBack, disabled: loading, children: "Back" }), _jsx(Button, { type: "submit", className: "flex-1", loading: loading, children: "Continue" })] })] }));
}
