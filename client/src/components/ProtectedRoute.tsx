import { Navigate, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuthStore } from "../stores/auth";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  const location = useLocation();
  const [setupChecked, setSetupChecked] = useState(typeof window === "undefined" || !window.electron);
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (typeof window === "undefined" || !window.electron?.getApiUrl) {
        if (!active) return;
        setNeedsSetup(false);
        setSetupChecked(true);
        return;
      }
      const url = await window.electron.getApiUrl();
      if (!active) return;
      const normalized = (url ?? "").trim();
      setNeedsSetup(normalized === "");
      setSetupChecked(true);
    };
    void run();
    return () => {
      active = false;
    };
  }, []);

  if (!setupChecked) return null;

  if (needsSetup) {
    return <Navigate to="/setup" replace state={{ from: location }} />;
  }

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
