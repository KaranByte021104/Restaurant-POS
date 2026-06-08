import { create } from "zustand";
import { persist } from "zustand/middleware";
const SESSION_OWNER_OUTLET_KEY = "pos-owner-active-outlet-id";
function readSessionOutletOverride() {
    if (typeof sessionStorage === "undefined")
        return null;
    try {
        const v = sessionStorage.getItem(SESSION_OWNER_OUTLET_KEY);
        return v && /^[0-9a-f-]{36}$/i.test(v) ? v : null;
    }
    catch {
        return null;
    }
}
function writeSessionOutletOverride(id) {
    if (typeof sessionStorage === "undefined")
        return;
    try {
        if (id)
            sessionStorage.setItem(SESSION_OWNER_OUTLET_KEY, id);
        else
            sessionStorage.removeItem(SESSION_OWNER_OUTLET_KEY);
    }
    catch {
        /* ignore */
    }
}
export function mapJwtToAuthUser(jwt, previous, nameOverride) {
    const staffId = jwt.staff_id ? String(jwt.staff_id) : null;
    const jwtName = typeof jwt.name === "string" && jwt.name.trim().length > 0
        ? jwt.name.trim()
        : typeof jwt.full_name === "string" && jwt.full_name.trim().length > 0
            ? jwt.full_name.trim()
            : null;
    return {
        role: String(jwt.role ?? "owner"),
        merchant_id: String(jwt.merchant_id ?? ""),
        outlet_id: jwt.outlet_id ? String(jwt.outlet_id) : null,
        staff_id: staffId,
        register_id: jwt.register_id ? String(jwt.register_id) : null,
        onboarding_phase: typeof jwt.onboarding_phase === "number" ? jwt.onboarding_phase : undefined,
        name: nameOverride ?? jwtName ?? previous?.name ?? (staffId ? "Team member" : "Owner"),
    };
}
export const useAuthStore = create()(persist((set, get) => ({
    accessToken: null,
    refreshToken: null,
    user: null,
    outletName: null,
    outletIdOverride: typeof window !== "undefined" ? readSessionOutletOverride() : null,
    isAuthenticated: false,
    setAuth: ({ accessToken, refreshToken, userJwt, outletName, name }) => {
        writeSessionOutletOverride(null);
        set({
            accessToken,
            refreshToken,
            user: mapJwtToAuthUser(userJwt, get().user, name),
            outletName: outletName ?? get().outletName,
            outletIdOverride: null,
            isAuthenticated: true,
        });
    },
    setOutletIdOverride: (outletId) => {
        writeSessionOutletOverride(outletId);
        set({ outletIdOverride: outletId });
    },
    clearAuth: () => {
        writeSessionOutletOverride(null);
        set({
            accessToken: null,
            refreshToken: null,
            user: null,
            outletName: null,
            outletIdOverride: null,
            isAuthenticated: false,
        });
    },
    setUserName: (name) => {
        const trimmed = name.trim();
        if (!trimmed)
            return;
        set((s) => ({
            user: s.user ? { ...s.user, name: trimmed } : s.user,
        }));
    },
}), {
    name: "pos-auth-store",
    partialize: (s) => ({
        accessToken: s.accessToken,
        refreshToken: s.refreshToken,
        user: s.user,
        outletName: s.outletName,
        isAuthenticated: s.isAuthenticated,
    }),
    merge: (persisted, current) => ({
        ...current,
        ...(typeof persisted === "object" && persisted !== null ? persisted : {}),
        outletIdOverride: readSessionOutletOverride(),
    }),
}));
const PIN_OUTLET_KEY = "pos-pin-outlet";
export function savePinOutletRef(ref) {
    try {
        localStorage.setItem(PIN_OUTLET_KEY, JSON.stringify(ref));
    }
    catch {
        /* ignore */
    }
}
export function loadPinOutletRef() {
    try {
        const raw = localStorage.getItem(PIN_OUTLET_KEY);
        if (!raw)
            return null;
        const v = JSON.parse(raw);
        return v?.id && v?.name ? v : null;
    }
    catch {
        return null;
    }
}
