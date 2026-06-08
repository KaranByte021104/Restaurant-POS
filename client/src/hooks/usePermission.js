import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { queryKeys } from "../lib/queryKeys";
import { useAuthStore } from "../stores/auth";
/**
 * Legacy UI keys and Sprint 15 matrix keys that mean the same capability.
 * GET /settings/permissions returns the full merged row from the server; this also
 * handles responses that only include sprint-shaped keys.
 */
const PERMISSION_ALIAS_GROUPS = [
    ["canTakeOrders", "can_create_order"],
    ["canManageMenu", "can_manage_menu"],
    ["canManageStaff", "can_manage_staff"],
    ["canManageOutlets", "can_manage_settings"],
    ["canCloseShift", "can_close_shift"],
    ["canOpenShift"],
    ["can_apply_discount"],
    ["can_view_reports"],
    ["can_view_inventory"],
    ["canViewMultiOutletReports"],
];
export function permissionGranted(row, key) {
    if (row[key] === true)
        return true;
    const group = PERMISSION_ALIAS_GROUPS.find((g) => g.includes(key));
    if (!group)
        return false;
    return group.some((k) => row[k] === true);
}
/** Single query for `/settings/permissions` — use for loading gates + `check(key)`. */
export function usePermissionsQuery() {
    const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
    const role = useAuthStore((s) => s.user?.role);
    const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
    const enabled = Boolean(isAuthenticated && role && merchantId);
    const q = useQuery({
        queryKey: queryKeys.settings.permissions.detail(merchantId),
        queryFn: async () => {
            const res = await api.get("/settings/permissions");
            return res.data;
        },
        staleTime: 5 * 60 * 1000,
        retry: false,
        enabled,
    });
    const row = role && q.data?.matrix ? q.data.matrix[role] : undefined;
    const check = (key) => {
        if (role === "owner")
            return true;
        if (!row)
            return false;
        return permissionGranted(row, key);
    };
    /** Permissions loaded for the current role (not loading, not error-skipped). */
    const isReady = enabled && q.isSuccess && (role === "owner" || Boolean(row));
    return { ...q, check, row, role, isReady };
}
/** True if the current role has the permission (false while still loading — prefer `isReady` + `check` for gates). */
export function usePermission(permissionKey) {
    const { check, isSuccess, row, role } = usePermissionsQuery();
    if (role === "owner")
        return true;
    if (!isSuccess || !row)
        return false;
    return check(permissionKey);
}
export function usePermissionMatrix() {
    const { data, isLoading, isError } = usePermissionsQuery();
    return {
        matrix: data?.matrix,
        permissionDefinitions: data?.permissionDefinitions,
        isLoading,
        isError,
    };
}
