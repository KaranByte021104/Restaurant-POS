import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useOutletSocket } from "../providers/SocketProvider";
import { queryKeys } from "../lib/queryKeys";
import { api } from "../lib/api";
import { useEffectiveOutletId } from "./useEffectiveOutletId";
export function usePreferences() {
    const outlet_id = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const socket = useOutletSocket();
    const { data } = useQuery({
        queryKey: outlet_id ? queryKeys.settings.preferences.detail(outlet_id) : ["preferences", "none"],
        queryFn: async () => (await api.get("/settings/preferences")).data,
        enabled: Boolean(outlet_id),
        staleTime: 1000 * 60 * 5,
    });
    useEffect(() => {
        if (!socket || !outlet_id)
            return;
        const handleUpdate = (newPrefs) => {
            if (newPrefs) {
                queryClient.setQueryData(queryKeys.settings.preferences.detail(outlet_id), newPrefs);
            }
            else {
                queryClient.invalidateQueries({ queryKey: queryKeys.settings.preferences.detail(outlet_id) });
            }
        };
        const handleChargesUpdate = () => {
            // Invalidate both settings list and any active order/bill calculations
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.additionalCharges(outlet_id) });
            queryClient.invalidateQueries({ queryKey: ["orders"] });
            queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
            handleUpdate();
        };
        const handleTaxesUpdate = () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.taxGroups(outlet_id) });
            queryClient.invalidateQueries({ queryKey: ["orders"] });
            queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
            handleUpdate();
        };
        const handlePromoUpdate = () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.settings.promoRules(outlet_id) });
            queryClient.invalidateQueries({ queryKey: ["promoRules", outlet_id] });
            queryClient.invalidateQueries({ queryKey: ["orders"] });
            queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
            handleUpdate();
        };
        socket.on("PREFERENCES_UPDATED", handleUpdate);
        socket.on("OUTLET_PREFERENCES_UPDATED", handleUpdate);
        socket.on("ADDITIONAL_CHARGES_UPDATED", handleChargesUpdate);
        socket.on("TAX_GROUPS_UPDATED", handleTaxesUpdate);
        socket.on("PROMO_RULES_UPDATED", handlePromoUpdate);
        return () => {
            socket.off("PREFERENCES_UPDATED", handleUpdate);
            socket.off("OUTLET_PREFERENCES_UPDATED", handleUpdate);
            socket.off("ADDITIONAL_CHARGES_UPDATED", handleChargesUpdate);
            socket.off("TAX_GROUPS_UPDATED", handleTaxesUpdate);
            socket.off("PROMO_RULES_UPDATED", handlePromoUpdate);
        };
    }, [socket, outlet_id, queryClient]);
    return {
        ...(data ?? {}),
        loyaltyEnabled: data?.loyaltyEnabled ?? false,
        kotEnabled: data?.kotEnabled ?? true,
        tipEnabled: data?.tipEnabled ?? false,
        inventoryEnabled: data?.inventoryEnabled ?? false,
        discountRequiresManager: data?.discountRequiresManager ?? false,
        discountManagerThreshold: data?.discountManagerThreshold ?? 0,
        defaultSlotDuration: data?.defaultReservationSlotMinutes ?? 90,
    };
}
