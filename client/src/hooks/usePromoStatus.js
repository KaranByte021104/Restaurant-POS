import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useEffectiveOutletId } from "./useEffectiveOutletId";
export function usePromoStatus() {
    const outletId = useEffectiveOutletId();
    const { data, isLoading, isError } = useQuery({
        queryKey: outletId ? ["promoRules", outletId] : ["promoRules", "none"],
        queryFn: async () => {
            const res = await api.get("/settings/promo-rules/active-check");
            return res.data.hasActiveRules;
        },
        enabled: Boolean(outletId),
        staleTime: 5 * 60 * 1000,
    });
    return {
        hasActiveRules: data ?? false,
        isLoading,
        isError,
    };
}
