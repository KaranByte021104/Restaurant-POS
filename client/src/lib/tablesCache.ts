import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "./queryKeys";
import type { TableRow } from "../types/tables";

export function mergeTableIntoTablesCache(queryClient: QueryClient, outletId: string, table: TableRow) {
  queryClient.setQueryData<TableRow[]>(queryKeys.tables(outletId), (old) => {
    if (!old) return old;
    const i = old.findIndex((t) => t.id === table.id);
    if (i < 0) return [...old, table];
    const next = [...old];
    next[i] = table;
    return next;
  });
}

export function mergePositionsIntoTablesCache(
  queryClient: QueryClient,
  outletId: string,
  positions: Array<{ id: string; posX: number; posY: number }>,
) {
  const posMap = new Map(positions.map((p) => [p.id, p]));
  queryClient.setQueryData<TableRow[]>(queryKeys.tables(outletId), (old) => {
    if (!old) return old;
    return old.map((t) => {
      const p = posMap.get(t.id);
      return p ? { ...t, posX: p.posX, posY: p.posY } : t;
    });
  });
}
