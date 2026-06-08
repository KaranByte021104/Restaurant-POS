import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { queryKeys } from "../lib/queryKeys";
import { loadPinOutletRef, savePinOutletRef, useAuthStore } from "../stores/auth";
import { Card } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { Button } from "../components/ui/Button";
import { PinPad } from "../components/ui/PinPad";
import { Spinner } from "../components/ui/Spinner";
const passwordSchema = z.object({
    email: z.string().email(),
    password: z.string().min(8),
});
const uuidOk = (s) => z.string().uuid().safeParse(s).success;
export function LoginPage() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const queryClient = useQueryClient();
    const setAuth = useAuthStore((s) => s.setAuth);
    const [mode, setMode] = useState(() => searchParams.get("mode") === "pin" ? "pin" : "password");
    const [showPassword, setShowPassword] = useState(false);
    useEffect(() => {
        const el = window.electron;
        if (!el?.getApiUrl)
            return;
        void el.getApiUrl().then((url) => {
            if (!(url ?? "").trim()) {
                void navigate("/setup", { replace: true });
            }
        });
    }, [navigate]);
    useEffect(() => {
        if (searchParams.get("mode") === "pin")
            setMode("pin");
    }, [searchParams]);
    useEffect(() => {
        setShowPassword(false);
    }, [mode]);
    const [formError, setFormError] = useState(null);
    const { register, handleSubmit, formState: { errors }, } = useForm({ resolver: zodResolver(passwordSchema), mode: "onBlur" });
    const passwordMutation = useMutation({
        mutationFn: async (body) => {
            const res = await api.post("/auth/login", body);
            return res.data;
        },
        onSuccess: (data) => {
            setFormError(null);
            const oid = data.user.outlet_id;
            if (oid != null && String(oid)) {
                const idStr = String(oid);
                const prev = loadPinOutletRef();
                savePinOutletRef({ id: idStr, name: prev?.id === idStr ? prev.name : "Outlet" });
            }
            setAuth({
                accessToken: data.accessToken,
                refreshToken: data.refreshToken,
                userJwt: data.user,
                name: data.name,
            });
            queryClient.invalidateQueries({ queryKey: queryKeys.auth.root });
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });
            const phase = data.user.onboarding_phase;
            if (phase !== undefined && phase < 3) {
                navigate("/onboarding");
            }
            else {
                navigate("/app/dashboard");
            }
        },
        onError: (err) => {
            if (isAxiosError(err)) {
                const status = err.response?.status;
                const msg = err.response?.data && typeof err.response.data === "object" && "message" in err.response.data
                    ? String(err.response.data.message ?? "")
                    : "";
                if (status === 403) {
                    setFormError("Invalid email or password.");
                    return;
                }
                if (status === 503 && msg) {
                    setFormError(msg);
                    return;
                }
                if (msg) {
                    setFormError(msg);
                    return;
                }
            }
            setFormError("Something went wrong. Please try again.");
        },
    });
    return (_jsx("div", { className: "flex min-h-screen min-w-[1024px] items-center justify-center bg-surface p-6", children: _jsxs(Card, { className: "w-full max-w-md", children: [_jsx("h1", { className: "mb-6 text-center text-title font-semibold text-primary", children: "Restaurant POS" }), _jsxs("div", { className: "mb-6 flex rounded-lg border border-border bg-surface p-1", children: [_jsx("button", { type: "button", className: cn("flex-1 rounded-md py-2.5 text-label font-medium transition-colors", mode === "password" ? "bg-accent text-white shadow-sm" : "text-muted hover:text-primary"), onClick: () => setMode("password"), children: "Password login" }), _jsx("button", { type: "button", className: cn("flex-1 rounded-md py-2.5 text-label font-medium transition-colors", mode === "pin" ? "bg-accent text-white shadow-sm" : "text-muted hover:text-primary"), onClick: () => setMode("pin"), children: "PIN login" })] }), mode === "password" ? (_jsxs(_Fragment, { children: [_jsxs("form", { className: "flex flex-col gap-4", onSubmit: handleSubmit((v) => passwordMutation.mutate(v)), children: [_jsx(Input, { label: "Email", type: "email", autoComplete: "email", ...register("email"), error: errors.email?.message }), _jsxs("div", { className: "flex flex-col gap-1", children: [_jsx("label", { className: "text-label uppercase tracking-wide text-muted", htmlFor: "login-password", children: "Password" }), _jsxs("div", { className: "relative", children: [_jsx("input", { id: "login-password", className: "h-9 w-full rounded-lg border bg-card px-3 pr-10 text-body text-primary shadow-none outline-none transition-shadow placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent", type: showPassword ? "text" : "password", autoComplete: "current-password", ...register("password") }), _jsx("button", { type: "button", className: "absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-primary", onClick: () => setShowPassword((s) => !s), "aria-label": showPassword ? "Hide password" : "Show password", title: showPassword ? "Hide password" : "Show password", children: showPassword ? _jsx(EyeOff, { className: "h-4 w-4" }) : _jsx(Eye, { className: "h-4 w-4" }) })] }), errors.password?.message ? _jsx("p", { className: "text-label text-danger", children: errors.password.message }) : null] }), formError ? _jsx("p", { className: "text-body text-danger", children: formError }) : null, _jsx(Button, { type: "submit", className: "w-full", loading: passwordMutation.isPending, children: "Sign in" })] }), _jsxs("p", { className: "mt-4 text-center text-body text-muted", children: ["New merchant?", " ", _jsx(Link, { to: "/onboarding", className: "text-accent underline-offset-2 hover:underline", children: "Start onboarding" })] })] })) : (_jsx(PinLoginSection, { onSwitchToPassword: () => setMode("password"), onAuthed: () => {
                        queryClient.invalidateQueries({ queryKey: queryKeys.auth.root });
                        queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });
                        navigate("/app/dashboard");
                    }, setAuth: setAuth }))] }) }));
}
function resolvePinOutletId(searchParams) {
    const q = searchParams.get("outletId");
    if (q && uuidOk(q))
        return q;
    const envRaw = import.meta.env.VITE_PIN_LOGIN_OUTLET_ID;
    const env = typeof envRaw === "string" ? envRaw.trim() : "";
    if (env && uuidOk(env))
        return env;
    const stored = loadPinOutletRef();
    if (stored?.id && uuidOk(stored.id))
        return stored.id;
    return "";
}
function PinLoginSection({ onSwitchToPassword, onAuthed, setAuth, }) {
    const [searchParams] = useSearchParams();
    const outletId = resolvePinOutletId(searchParams);
    const [selectedRole, setSelectedRole] = useState(null);
    const [pin, setPin] = useState("");
    const [shake, setShake] = useState(false);
    const [pinError, setPinError] = useState(null);
    useEffect(() => {
        setSelectedRole(null);
        setPin("");
        setPinError(null);
    }, [outletId]);
    const rolesQuery = useQuery({
        queryKey: queryKeys.auth.pinRoles(outletId),
        queryFn: async () => {
            const res = await api.get("/auth/pin-roles", { params: { outlet_id: outletId } });
            return res.data;
        },
        enabled: uuidOk(outletId),
    });
    const pinMutation = useMutation({
        mutationFn: async () => {
            if (!selectedRole)
                throw new Error("No role selected");
            const res = await api.post("/auth/pin-login", {
                outlet_id: outletId,
                pin,
                role: selectedRole,
            });
            return res.data;
        },
        onSuccess: (data) => {
            setPinError(null);
            const prev = loadPinOutletRef();
            savePinOutletRef({ id: outletId, name: prev?.id === outletId ? prev.name : "Outlet" });
            setAuth({
                accessToken: data.accessToken,
                refreshToken: data.refreshToken,
                userJwt: data.user,
                name: data.name,
            });
            onAuthed();
        },
        onError: (err) => {
            setPin("");
            setShake(true);
            window.setTimeout(() => setShake(false), 450);
            if (isAxiosError(err) && err.response?.status === 403) {
                setPinError("Wrong PIN for this role.");
                return;
            }
            if (isAxiosError(err)) {
                const msg = err.response?.data && typeof err.response.data === "object" && "message" in err.response.data
                    ? String(err.response.data.message ?? "")
                    : "";
                if (msg) {
                    setPinError(msg);
                    return;
                }
            }
            setPinError("Something went wrong. Try again.");
        },
    });
    const canSubmitPin = pin.length === 4 && outletId.length > 0 && selectedRole !== null;
    const masked = useMemo(() => "●".repeat(pin.length), [pin.length]);
    const goBackToRoles = () => {
        setSelectedRole(null);
        setPin("");
        setPinError(null);
    };
    return (_jsxs("div", { className: "flex flex-col gap-4", children: [!uuidOk(outletId) ? (_jsx("p", { className: "text-body text-muted", children: "PIN login is not set up on this device yet. Sign in with password once (after onboarding), or ask your admin to configure this terminal." })) : rolesQuery.isLoading ? (_jsx("div", { className: "flex justify-center py-8", children: _jsx(Spinner, { size: "md" }) })) : rolesQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: isAxiosError(rolesQuery.error) && rolesQuery.error.response?.status === 404
                    ? "This outlet could not be found. Use password login or contact your admin."
                    : "Could not load roles." })) : selectedRole === null ? (_jsxs(_Fragment, { children: [_jsx("p", { className: "text-body font-medium text-primary", children: "Select your role to continue." }), _jsx("ul", { className: "flex flex-col gap-2", children: (rolesQuery.data ?? []).map((r) => (_jsx("li", { children: _jsx("button", { type: "button", onClick: () => {
                                    setSelectedRole(r.role);
                                    setPinError(null);
                                }, className: "w-full rounded-xl border border-border bg-card px-4 py-3 text-left font-semibold text-primary transition-colors hover:bg-surface", children: r.label }) }, r.role))) }), (rolesQuery.data?.length ?? 0) === 0 ? (_jsx("p", { className: "text-body text-muted", children: "No roles with a PIN set for this outlet. Ask a manager." })) : null] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("p", { className: "text-body text-primary", children: "Enter your PIN" }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: goBackToRoles, children: "Change role" })] }), _jsx("div", { className: cn("rounded-lg border border-border bg-card px-3 py-2 text-center text-body tracking-widest transition-transform", shake ? "animate-shake border-danger" : ""), children: masked.padEnd(4, "○") }), pinError ? _jsx("p", { className: "text-body text-danger", children: pinError }) : null, _jsx("div", { className: "flex justify-center", children: _jsx(PinPad, { value: pin, onChange: setPin }) }), _jsx(Button, { type: "button", className: "w-full", disabled: !canSubmitPin, loading: pinMutation.isPending, onClick: () => pinMutation.mutate(), children: "Sign in" })] })), _jsx("p", { className: "text-center text-body", children: _jsx("button", { type: "button", className: "text-accent underline-offset-2 hover:underline", onClick: onSwitchToPassword, children: "Use password login" }) })] }));
}
