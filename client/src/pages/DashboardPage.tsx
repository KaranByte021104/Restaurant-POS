import { useAuthStore } from "../stores/auth";
import { OwnerDashboardView } from "../components/dashboard/OwnerDashboardView";
import { StaffDashboardView } from "../components/dashboard/StaffDashboardView";

export function DashboardPage() {
  const role = useAuthStore((s) => s.user?.role);

  if (role === "owner") {
    return <OwnerDashboardView />;
  }

  return <StaffDashboardView />;
}
