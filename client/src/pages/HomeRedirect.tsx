import { Navigate } from "react-router-dom";
import { useAuthStore } from "../stores/auth";

export function HomeRedirect() {
  const { accessToken, user } = useAuthStore();

  if (!accessToken || !user) {
    return <Navigate to="/login" replace />;
  }

  if (user.onboarding_phase !== undefined && user.onboarding_phase < 3) {
    return <Navigate to="/onboarding" replace />;
  }

  return <Navigate to="/app/dashboard" replace />;
}
