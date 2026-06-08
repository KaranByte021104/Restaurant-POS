import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PERMISSION_DEFINITIONS, PERMISSION_GROUP_LABELS, PERMISSION_GROUP_ORDER, PERMISSION_KEY_GROUPS, PERMISSION_KEYS, } from "@pos/shared";
import { Button } from "../../components/ui/Button";
import { Toggle } from "../../components/ui/Toggle";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
const ROLE_COLUMNS = ["owner", "manager", "cashier", "waiter", "kitchen_staff"];
const EDIT_ROLES = ["manager", "cashier", "waiter", "kitchen_staff"];
const ROLE_LABELS = {
    owner: "Owner",
    manager: "Manager",
    cashier: "Cashier",
    waiter: "Waiter",
    kitchen_staff: "Kitchen Staff",
};
function cloneMatrix(m) {
    return JSON.parse(JSON.stringify(m));
}
function countChanges(original, local) {
    if (!original || !local)
        return 0;
    let n = 0;
    for (const role of EDIT_ROLES) {
        for (const key of PERMISSION_KEYS) {
            if (original[role]?.[key] !== local[role]?.[key])
                n += 1;
        }
    }
    return n;
}
function buildPatch(original, local) {
    const patch = {};
    for (const role of EDIT_ROLES) {
        for (const key of PERMISSION_KEYS) {
            const before = original[role]?.[key] === true;
            const after = local[role]?.[key] === true;
            if (before !== after) {
                if (!patch[role])
                    patch[role] = {};
                patch[role][key] = after;
            }
        }
    }
    return patch;
}
function sortedDefinitionKeys() {
    const buckets = new Map();
    for (const g of PERMISSION_GROUP_ORDER)
        buckets.set(g, []);
    for (const def of PERMISSION_DEFINITIONS) {
        const g = PERMISSION_KEY_GROUPS[def.key];
        buckets.get(g).push(def.key);
    }
    return PERMISSION_GROUP_ORDER.flatMap((g) => buckets.get(g));
}
function defByKey() {
    const m = new Map();
    for (const d of PERMISSION_DEFINITIONS)
        m.set(d.key, d);
    return m;
}
export function PermissionsSettingsPage() {
    const canManage = usePermission("can_manage_settings");
    const queryClient = useQueryClient();
    const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
    const isOwner = useAuthStore((s) => s.user?.role === "owner");
    const originalRef = useRef(null);
    const [localMatrix, setLocalMatrix] = useState(null);
    const permissionsQuery = useQuery({
        queryKey: queryKeys.settings.permissions.detail(merchantId),
        queryFn: async () => {
            const res = await api.get("/settings/permissions");
            return res.data;
        },
        enabled: Boolean(merchantId && canManage && isOwner),
    });
    useEffect(() => {
        if (permissionsQuery.data?.matrix) {
            const c = cloneMatrix(permissionsQuery.data.matrix);
            originalRef.current = c;
            setLocalMatrix(cloneMatrix(permissionsQuery.data.matrix));
        }
    }, [permissionsQuery.data?.matrix]);
    const changeCount = useMemo(() => countChanges(originalRef.current, localMatrix), [localMatrix]);
    const sections = useMemo(() => {
        const keys = sortedDefinitionKeys();
        const out = [];
        for (const key of keys) {
            const g = PERMISSION_KEY_GROUPS[key];
            const last = out[out.length - 1];
            if (!last || last.group !== g)
                out.push({ group: g, keys: [key] });
            else
                last.keys.push(key);
        }
        return out;
    }, []);
    const setCell = useCallback((role, key, value) => {
        if (role === "owner")
            return;
        setLocalMatrix((prev) => {
            if (!prev)
                return prev;
            const next = cloneMatrix(prev);
            if (!next[role])
                next[role] = {};
            next[role][key] = value;
            return next;
        });
    }, []);
    const saveMutation = useMutation({
        mutationFn: async (patch) => {
            const res = await api.patch("/settings/permissions", patch);
            return res.data;
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });
            emitToast("Permissions saved.", "info");
            const c = cloneMatrix(data.matrix);
            originalRef.current = c;
            setLocalMatrix(c);
        },
    });
    const [saveError, setSaveError] = useState(null);
    const onSave = () => {
        setSaveError(null);
        const orig = originalRef.current;
        if (!orig || !localMatrix)
            return;
        const patch = buildPatch(orig, localMatrix);
        if (Object.keys(patch).length === 0)
            return;
        saveMutation.mutate(patch, {
            onError: (e) => setSaveError(getApiErrorMessage(e)),
        });
    };
    if (!canManage || !isOwner) {
        return (_jsxs("div", { className: "rounded-xl border border-border bg-card p-8 text-center", children: [_jsx("p", { className: "text-body text-muted", children: "You don't have access to change role permissions." }), _jsx("p", { className: "mt-2 text-label text-muted", children: "Only the business owner can manage the permissions matrix." })] }));
    }
    if (permissionsQuery.isLoading || !localMatrix) {
        return _jsx("p", { className: "text-body text-muted", children: "Loading permissions\u2026" });
    }
    if (permissionsQuery.isError) {
        return _jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(permissionsQuery.error) });
    }
    const defMap = defByKey();
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-4", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Permissions" }), _jsxs(Button, { type: "button", onClick: onSave, disabled: changeCount === 0, loading: saveMutation.isPending, children: ["Save (", changeCount, " ", changeCount === 1 ? "change" : "changes", ")"] })] }), saveError ? _jsx("p", { className: "text-label text-danger", children: saveError }) : null, _jsx("div", { className: "overflow-x-auto rounded-xl border border-border bg-card", children: _jsxs("div", { className: "grid min-w-[720px] gap-0", style: {
                        gridTemplateColumns: "200px repeat(5, minmax(0, 1fr))",
                    }, children: [_jsx("div", { className: "sticky left-0 z-20 border-b border-r border-border bg-card px-3 py-3 text-label font-medium text-muted" }), ROLE_COLUMNS.map((role) => (_jsx("div", { className: "sticky top-0 z-10 border-b border-border bg-surface/95 px-2 py-3 text-center text-label font-semibold text-primary backdrop-blur-sm", children: _jsxs("span", { className: "inline-flex items-center justify-center gap-1", children: [ROLE_LABELS[role] ?? role, role === "owner" ? (_jsx("span", { className: "text-muted", title: "Owner permissions cannot be modified.", children: _jsx(Lock, { className: "h-3.5 w-3.5", strokeWidth: 2 }) })) : null] }) }, role))), sections.map(({ group, keys: gKeys }) => (_jsxs("div", { className: "contents", children: [_jsx("div", { className: "col-span-6 border-b border-border bg-muted/30 px-3 py-2 text-label font-medium text-muted", children: PERMISSION_GROUP_LABELS[group] }), gKeys.map((key) => {
                                    const def = defMap.get(key);
                                    return (_jsxs("div", { className: "contents", children: [_jsx("div", { className: "sticky left-0 z-[1] border-b border-r border-border bg-card px-3 py-2 text-body text-primary", children: _jsx("span", { title: def.description, children: def.label }) }), ROLE_COLUMNS.map((role) => {
                                                const ownerCol = role === "owner";
                                                const checked = ownerCol ? true : localMatrix[role]?.[key] === true;
                                                return (_jsx("div", { className: "flex items-center justify-center border-b border-border py-2", children: _jsx(Toggle, { checked: checked, disabled: ownerCol, onChange: (v) => setCell(role, key, v), "aria-label": `${def.label} for ${ROLE_LABELS[role]}` }) }, `${key}-${role}`));
                                            })] }, key));
                                })] }, group)))] }) })] }));
}
