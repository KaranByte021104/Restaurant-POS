import { queryKeys } from "./queryKeys";
export function mergeTableIntoTablesCache(queryClient, outletId, table) {
    queryClient.setQueryData(queryKeys.tables(outletId), (old) => {
        if (!old)
            return old;
        const i = old.findIndex((t) => t.id === table.id);
        if (i < 0)
            return [...old, table];
        const next = [...old];
        next[i] = table;
        return next;
    });
}
export function mergePositionsIntoTablesCache(queryClient, outletId, positions) {
    const posMap = new Map(positions.map((p) => [p.id, p]));
    queryClient.setQueryData(queryKeys.tables(outletId), (old) => {
        if (!old)
            return old;
        return old.map((t) => {
            const p = posMap.get(t.id);
            return p ? { ...t, posX: p.posX, posY: p.posY } : t;
        });
    });
}
