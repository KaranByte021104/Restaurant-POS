import { Lock } from "lucide-react";
import { Outlet } from "react-router-dom";
import { Card } from "../../components/ui/Card";
import { usePermission } from "../../hooks/usePermission";

export function ReportsLayout() {
  const canView = usePermission("can_view_reports");

  if (!canView) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-4">
        <Card className="max-w-md space-y-4 p-8 text-center shadow-soft">
          <div className="flex justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface text-muted">
              <Lock className="h-7 w-7" strokeWidth={1.5} aria-hidden />
            </span>
          </div>
          <h1 className="text-heading font-semibold text-primary">Access denied</h1>
          <p className="text-body text-muted">You don&apos;t have access to reports.</p>
        </Card>
      </div>
    );
  }

  return (
    <>
      <Outlet />
    </>
  );
}
