import { queryKeys } from "./queryKeys";
import { pathnameOnly, resolveRequestPath } from "./offlineGetCache";
function parseConfigBody(data) {
    if (data === undefined || data === null)
        return {};
    if (typeof data === "string") {
        try {
            return JSON.parse(data);
        }
        catch {
            return {};
        }
    }
    if (typeof FormData !== "undefined" && data instanceof FormData)
        return {};
    return data;
}
function findMenuItem(menu, menuItemId) {
    return menu?.find((m) => m.id === menuItemId);
}
function buildLineFromPayloadItem(item, menu) {
    const mi = findMenuItem(menu, item.menuItemId);
    const variant = mi?.variants.find((v) => v.id === item.variantId) ?? mi?.variants[0];
    const unitPrice = variant?.price ?? mi?.basePrice ?? 0;
    const menuItemName = mi?.name ?? "Item";
    const variantName = variant?.name ?? null;
    const lineTotal = unitPrice * item.quantity;
    return {
        id: crypto.randomUUID(),
        menuItemId: item.menuItemId,
        menuItemName,
        variantId: item.variantId ?? null,
        variantName,
        quantity: item.quantity,
        unitPrice,
        lineTotal,
        notes: item.notes ?? null,
        course: item.course ?? null,
        kdsStatus: "pending",
        firedAt: null,
        addons: (item.addons ?? []).map((addonOptionId) => ({
            id: crypto.randomUUID(),
            addonOptionId,
            name: "",
            unitPrice: 0,
        })),
        kitchenTicket: null,
    };
}
function toActiveRow(o) {
    return {
        id: o.id,
        invoiceNumber: o.invoiceNumber,
        serviceMode: o.serviceMode,
        status: o.status,
        tableName: o.table?.name ?? null,
        staffName: o.staff?.fullName ?? null,
        itemCount: o.items.length,
        totalAmount: o.grandTotal,
        createdAt: o.createdAt,
        isOnHold: o.isOnHold,
        holdStartedAt: o.holdStartedAt,
    };
}
function upsertActiveOrder(queryClient, outletId, order) {
    const key = queryKeys.orders.active(outletId);
    const nextRow = toActiveRow(order);
    const prev = queryClient.getQueryData(key) ?? [];
    const idx = prev.findIndex((r) => r.id === nextRow.id);
    const next = idx >= 0 ? [...prev.slice(0, idx), nextRow, ...prev.slice(idx + 1)] : [...prev, nextRow];
    queryClient.setQueryData(key, next);
}
export function buildSyntheticOrderWrite(localOrderId, body, queryClient, outletId, existingOrderId) {
    const menu = queryClient.getQueryData(queryKeys.menu.items(outletId));
    const now = new Date().toISOString();
    const items = body.items.map((it) => buildLineFromPayloadItem(it, menu));
    const subtotal = items.reduce((s, l) => s + l.lineTotal, 0);
    const id = existingOrderId ?? localOrderId;
    const synthetic = {
        id,
        invoiceNumber: 0,
        serviceMode: body.serviceMode,
        status: "created",
        notes: body.notes ?? null,
        isOnHold: false,
        holdStartedAt: null,
        subtotal,
        discountTotal: 0,
        taxTotal: 0,
        grandTotal: subtotal,
        tipAmount: 0,
        staffPromoPickIds: body.staffSelectedPromoRuleIds ?? [],
        createdAt: now,
        updatedAt: now,
        table: null,
        staff: null,
        customer: null,
        items,
        kitchenTickets: [],
        discounts: [],
        payments: [],
    };
    return synthetic;
}
export function buildSyntheticMutationData(config, localId, queryClient, outletId) {
    const method = (config.method ?? "get").toUpperCase();
    const path = pathnameOnly(resolveRequestPath(config.baseURL, config.url));
    const body = parseConfigBody(config.data);
    if (method === "POST" && /\/api\/v1\/orders$/i.test(path)) {
        if (!localId || !outletId)
            return { ok: true };
        const created = buildSyntheticOrderWrite(localId, body, queryClient, outletId);
        queryClient.setQueryData(queryKeys.orders.detail(created.id), created);
        upsertActiveOrder(queryClient, outletId, created);
        return created;
    }
    const addItems = path.match(/\/api\/v1\/orders\/([^/]+)\/items$/i);
    if (method === "POST" && addItems?.[1] && outletId) {
        const orderId = addItems[1];
        const payload = body;
        const itemsPayload = payload.items ?? [];
        const fakeBody = {
            serviceMode: "dine_in",
            items: itemsPayload,
            staffSelectedPromoRuleIds: Array.isArray(body.staffSelectedPromoRuleIds)
                ? body.staffSelectedPromoRuleIds
                : undefined,
        };
        const existing = queryClient.getQueryData(queryKeys.orders.detail(orderId));
        const merged = buildSyntheticOrderWrite(orderId, fakeBody, queryClient, outletId, orderId);
        const next = existing
            ? {
                ...existing,
                items: [...(existing.items ?? []), ...(merged.items ?? [])],
                subtotal: (existing.subtotal ?? 0) + (merged.subtotal ?? 0),
                grandTotal: (existing.grandTotal ?? 0) + (merged.grandTotal ?? 0),
                updatedAt: new Date().toISOString(),
            }
            : merged;
        queryClient.setQueryData(queryKeys.orders.detail(orderId), next);
        upsertActiveOrder(queryClient, outletId, next);
        return next;
    }
    const status = path.match(/\/api\/v1\/orders\/([^/]+)\/status$/i);
    if (method === "PATCH" && status?.[1]) {
        const orderId = status[1];
        const nextStatus = typeof body.status === "string" && body.status.trim().length > 0 ? body.status.trim() : null;
        if (!nextStatus)
            return { ok: true };
        const existing = queryClient.getQueryData(queryKeys.orders.detail(orderId));
        if (!existing)
            return { ok: true };
        const isSent = nextStatus === "sent_to_kitchen";
        const next = {
            ...existing,
            status: nextStatus,
            updatedAt: new Date().toISOString(),
            items: (existing.items ?? []).map((it) => isSent && it.kdsStatus === "pending" ? { ...it, kdsStatus: "preparing" } : it),
        };
        queryClient.setQueryData(queryKeys.orders.detail(orderId), next);
        if (outletId)
            upsertActiveOrder(queryClient, outletId, next);
        return next;
    }
    if (localId)
        return { ok: true, localId };
    return { ok: true };
}
