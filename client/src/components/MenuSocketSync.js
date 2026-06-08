import { useQueryClient } from "@tanstack/react-query";
import { useSocketEvent } from "../hooks/useSocketEvent";
import { useEffectiveOutletId } from "../hooks/useEffectiveOutletId";
/** Invalidates menu queries when another terminal updates the menu. */
export function MenuSocketSync() {
    const queryClient = useQueryClient();
    const outletId = useEffectiveOutletId();
    useSocketEvent("MENU_UPDATED", (payload) => {
        if (!outletId || payload?.outlet_id !== outletId)
            return;
        void queryClient.invalidateQueries({ queryKey: ["menu"] });
    });
    return null;
}
