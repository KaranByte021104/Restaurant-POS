import { useQueryClient } from "@tanstack/react-query";
import { useSocketEvent } from "./useSocketEvent";
import { queryKeys } from "../lib/queryKeys";
export function useMenuRealtime(outletId) {
    const queryClient = useQueryClient();
    useSocketEvent("MENU_UPDATED", (payload) => {
        if (!outletId || payload?.outlet_id !== outletId)
            return;
        // Invalidate categories and items
        void queryClient.invalidateQueries({ queryKey: queryKeys.menu.categories(outletId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.menu.items(outletId) });
        // Also clear specific detail queries if any (wildcard)
        void queryClient.invalidateQueries({ queryKey: ["menu", "items"] });
    });
}
