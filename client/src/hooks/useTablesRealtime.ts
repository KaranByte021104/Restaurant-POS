import { useQueryClient } from "@tanstack/react-query";
import { useSocketEvent } from "./useSocketEvent";
import { mergePositionsIntoTablesCache, mergeTableIntoTablesCache } from "../lib/tablesCache";
import type { TableRow } from "../types/tables";

type TableStatusPayload = { outlet_id?: string; table?: TableRow };
type FloorPayload = { outlet_id?: string; positions?: Array<{ id: string; posX: number; posY: number }> };

export function useTablesRealtime(
  outletId: string | null | undefined,
  options?: { onExternalFloorPlan?: () => void },
) {
  const queryClient = useQueryClient();

  useSocketEvent<TableStatusPayload>("TABLE_STATUS_UPDATED", (payload) => {
    if (!outletId || payload?.outlet_id !== outletId || !payload.table) return;
    mergeTableIntoTablesCache(queryClient, outletId, payload.table);
  });

  useSocketEvent<FloorPayload>("FLOOR_PLAN_UPDATED", (payload) => {
    if (!outletId || payload?.outlet_id !== outletId || !payload.positions?.length) return;
    mergePositionsIntoTablesCache(queryClient, outletId, payload.positions);
    options?.onExternalFloorPlan?.();
  });
}
