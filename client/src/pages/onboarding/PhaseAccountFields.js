import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
const schema = z
    .object({
    business_name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(8).max(20),
    password: z.string().min(8),
    confirm: z.string().min(8),
})
    .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Passwords must match" });
export function PhaseAccountFields({ loading, errorMessage, onSubmit, }) {
    const { register, handleSubmit, formState: { errors }, } = useForm({ resolver: zodResolver(schema), mode: "onBlur" });
    return (_jsxs("form", { className: "flex flex-col gap-4", onSubmit: handleSubmit(({ confirm: _c, ...rest }) => onSubmit(rest)), children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Create your account" }), _jsx(Input, { label: "Business name", ...register("business_name"), error: errors.business_name?.message }), _jsx(Input, { label: "Email", type: "email", autoComplete: "email", ...register("email"), error: errors.email?.message }), _jsx(Input, { label: "Phone", type: "tel", ...register("phone"), error: errors.phone?.message }), _jsx(Input, { label: "Password", type: "password", autoComplete: "new-password", ...register("password"), error: errors.password?.message }), _jsx(Input, { label: "Confirm password", type: "password", autoComplete: "new-password", ...register("confirm"), error: errors.confirm?.message }), errorMessage ? _jsx("p", { className: "text-body text-danger", children: errorMessage }) : null, _jsx(Button, { type: "submit", loading: loading, className: "w-full", children: "Continue" })] }));
}
