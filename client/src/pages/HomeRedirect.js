import { jsx as _jsx } from "react/jsx-runtime";
import { Navigate } from "react-router-dom";
import { useAuthStore } from "../stores/auth";
export function HomeRedirect() {
    const { accessToken, user } = useAuthStore();
    if (!accessToken || !user) {
        return _jsx(Navigate, { to: "/login", replace: true });
    }
    if (user.onboarding_phase !== undefined && user.onboarding_phase < 3) {
        return _jsx(Navigate, { to: "/onboarding", replace: true });
    }
    return _jsx(Navigate, { to: "/app/dashboard", replace: true });
}
