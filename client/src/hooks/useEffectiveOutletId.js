import { useAuthStore } from "../stores/auth";
/** Outlet from JWT, or session-only override when owner picks an outlet on the dashboard (Sprint 16). */
export function useEffectiveOutletId() {
    return useAuthStore((s) => {
        if (s.user?.role === "owner" && s.outletIdOverride)
            return s.outletIdOverride;
        return s.user?.outlet_id ?? null;
    });
}
