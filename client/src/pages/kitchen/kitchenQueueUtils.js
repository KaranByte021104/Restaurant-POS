export function normalizeQueueResponse(data) {
    if (!data || !Array.isArray(data) || data.length === 0)
        return [];
    const first = data[0];
    if (first && typeof first === "object" && first !== null && "kitchenOrderId" in first) {
        return data;
    }
    if (first && typeof first === "object" && first !== null && "orders" in first) {
        return data.flatMap((g) => g.orders);
    }
    return [];
}
export function elapsedLabel(receivedAt, nowMs) {
    const start = new Date(receivedAt).getTime();
    if (Number.isNaN(start))
        return "—:—";
    const sec = Math.max(0, Math.floor((nowMs - start) / 1000));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
        return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
export function uniqueStations(tickets) {
    const set = new Set();
    for (const t of tickets) {
        set.add(t.station?.trim() || "Main");
    }
    return [...set].sort((a, b) => a.localeCompare(b));
}
export function courseLabel(course) {
    if (!course)
        return null;
    if (course === "starter")
        return "Starter";
    if (course === "main")
        return "Main";
    if (course === "dessert")
        return "Dessert";
    return course;
}
