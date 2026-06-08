import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { queryKeys } from "../../lib/queryKeys";
import { useOutletSocket } from "../../providers/SocketProvider";
import { useAuthStore } from "../../stores/auth";
/** Invalidates owner dashboard queries when `DASHBOARD_UPDATED` fires (Sprint 16). */
export function DashboardOwnerRealtimeSync() {
    const socket = useOutletSocket();
    const queryClient = useQueryClient();
    const role = useAuthStore((s) => s.user?.role);
    const merchantId = useAuthStore((s) => s.user?.merchant_id);
    useEffect(() => {
        if (!socket || role !== "owner" || !merchantId)
            return;
        const onUpdate = () => {
            // Refetch active dashboard queries immediately so cards update without manual refresh.
            void queryClient.refetchQueries({ queryKey: queryKeys.dashboardOverview(merchantId), type: "active" });
            void queryClient.refetchQueries({ queryKey: ["dashboard", "summary", merchantId], exact: false, type: "active" });
            void queryClient.refetchQueries({ queryKey: queryKeys.dashboardChart(merchantId), type: "active" });
            void queryClient.refetchQueries({ queryKey: queryKeys.dashboardTopProducts(merchantId), type: "active" });
            void queryClient.refetchQueries({ queryKey: queryKeys.dashboardOutletsStatus(merchantId), type: "active" });
            void queryClient.refetchQueries({ queryKey: queryKeys.dashboardActivity(merchantId), type: "active" });
            // Keep inactive cache entries stale so they refresh correctly on next visit.
            void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardOverview(merchantId) });
            void queryClient.invalidateQueries({ queryKey: ["dashboard", "summary", merchantId], exact: false });
            void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardChart(merchantId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardTopProducts(merchantId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardOutletsStatus(merchantId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardActivity(merchantId) });
        };
        socket.on("DASHBOARD_UPDATED", onUpdate);
        return () => {
            socket.off("DASHBOARD_UPDATED", onUpdate);
        };
    }, [socket, role, merchantId, queryClient]);
    return null;
}
