import { queryKeys } from "./queryKeys";
import { useAuthStore } from "../stores/auth";
function effectiveOutletId() {
    const { user, outletIdOverride } = useAuthStore.getState();
    if (!user)
        return null;
    if (user.role === "owner" && outletIdOverride)
        return outletIdOverride;
    return user.outlet_id;
}
export function pathnameOnly(fullPath) {
    const q = fullPath.indexOf("?");
    return q >= 0 ? fullPath.slice(0, q) : fullPath;
}
export function resolveRequestPath(baseURL, url) {
    if (!url)
        return "";
    if (url.startsWith("http://") || url.startsWith("https://")) {
        try {
            return new URL(url).pathname;
        }
        catch {
            return url;
        }
    }
    const b = (baseURL ?? "").replace(/\/$/, "");
    const p = url.startsWith("/") ? url : `/${url}`;
    const combined = b ? `${b}${p}` : p;
    return combined.replace(/\/{2,}/g, "/");
}
function defaultEmptyForPath(path) {
    if (/\/orders\/active$/i.test(path))
        return [];
    if (/\/orders$/i.test(path))
        return [];
    if (/\/tables$/i.test(path))
        return [];
    if (/\/tables\/sections$/i.test(path))
        return [];
    if (/\/reservations$/i.test(path))
        return [];
    if (/\/reservations\/calendar$/i.test(path))
        return [];
    if (/\/menu\/categories$/i.test(path))
        return [];
    if (/\/menu\/items$/i.test(path))
        return [];
    if (/\/inventory\/items$/i.test(path))
        return [];
    if (/\/inventory\/alerts$/i.test(path))
        return { lowStockAlerts: [], expiryAlerts: [] };
    return undefined;
}
export function resolveOfflineGetData(fullPath, queryClient) {
    const path = pathnameOnly(fullPath);
    const outletId = effectiveOutletId();
    if (path.match(/\/shifts\/current$/i)) {
        return queryClient.getQueryData(queryKeys.shifts.current);
    }
    if (!outletId)
        return undefined;
    if (path.match(/\/orders\/active$/i)) {
        return queryClient.getQueryData(queryKeys.orders.active(outletId));
    }
    if (path.match(/\/orders\/staff-pickable-promos$/i)) {
        return queryClient.getQueryData(queryKeys.orders.staffPickablePromos(outletId));
    }
    if (path.match(/\/orders$/i) && !path.match(/\/orders\//)) {
        return queryClient.getQueryData(queryKeys.orders.list(outletId));
    }
    const detail = path.match(/\/orders\/([^/]+)$/i);
    if (detail?.[1] && !["active", "merge"].includes(detail[1])) {
        const id = detail[1];
        return queryClient.getQueryData(queryKeys.orders.detail(id));
    }
    const bill = path.match(/\/orders\/([^/]+)\/bill$/i);
    if (bill?.[1]) {
        return queryClient.getQueryData(queryKeys.orders.bill(bill[1]));
    }
    const payments = path.match(/\/orders\/([^/]+)\/payments$/i);
    if (payments?.[1]) {
        return queryClient.getQueryData(queryKeys.orders.payments(payments[1]));
    }
    const invoice = path.match(/\/orders\/([^/]+)\/invoice$/i);
    if (invoice?.[1]) {
        return queryClient.getQueryData(queryKeys.orders.invoiceData(invoice[1]));
    }
    if (path.match(/\/tables$/i)) {
        return queryClient.getQueryData(queryKeys.tables(outletId));
    }
    if (path.match(/\/tables\/sections$/i)) {
        return queryClient.getQueryData([...queryKeys.tables(outletId), "sections"]);
    }
    const reservations = path.match(/\/reservations$/i);
    if (reservations) {
        const withDate = fullPath.match(/[?&]date=([^&]+)/i)?.[1];
        if (withDate) {
            return queryClient.getQueryData(queryKeys.reservations.list(outletId, decodeURIComponent(withDate)));
        }
    }
    if (path.match(/\/menu\/categories$/i)) {
        return queryClient.getQueryData(queryKeys.menu.categories(outletId));
    }
    if (path.match(/\/menu\/items$/i)) {
        return queryClient.getQueryData(queryKeys.menu.items(outletId));
    }
    if (path.match(/\/inventory\/alerts$/i)) {
        return queryClient.getQueryData(queryKeys.inventory.alerts(outletId));
    }
    if (path.match(/\/settings\/preferences$/i)) {
        return queryClient.getQueryData(queryKeys.settings.preferences.detail(outletId));
    }
    if (path.match(/\/settings\/custom-fields$/i)) {
        return queryClient.getQueryData(queryKeys.settings.customFields(outletId));
    }
    return undefined;
}
export function offlineGetFallback(fullPath) {
    return defaultEmptyForPath(pathnameOnly(fullPath));
}
