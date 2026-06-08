import { useQueryClient } from "@tanstack/react-query";
import { useSocketEvent } from "./useSocketEvent";
import { mergePositionsIntoTablesCache, mergeTableIntoTablesCache } from "../lib/tablesCache";
export function useTablesRealtime(outletId, options) {
    const queryClient = useQueryClient();
    useSocketEvent("TABLE_STATUS_UPDATED", (payload) => {
        if (!outletId || payload?.outlet_id !== outletId || !payload.table)
            return;
        mergeTableIntoTablesCache(queryClient, outletId, payload.table);
    });
    useSocketEvent("FLOOR_PLAN_UPDATED", (payload) => {
        if (!outletId || payload?.outlet_id !== outletId || !payload.positions?.length)
            return;
        mergePositionsIntoTablesCache(queryClient, outletId, payload.positions);
        options?.onExternalFloorPlan?.();
    });
}
