import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { ExpiryReportSlideOver } from "../../components/inventory/ExpiryReportSlideOver";
import { InventoryAlertsBanner } from "../../components/inventory/InventoryAlertsBanner";
import { Card } from "../../components/ui/Card";
import { cn } from "../../lib/cn";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/queryKeys";
import { useCanViewInventory } from "../../hooks/useCanViewInventory";
import { useAuthStore } from "../../stores/auth";
import type { InventoryAlertsResponse } from "../../types/inventory";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const tabs: Array<{ to: string; label: string; end?: boolean }> = [
  { to: "/app/inventory", label: "Items", end: true },
  { to: "/app/inventory/movements", label: "Movements" },
  { to: "/app/inventory/wastage", label: "Wastage" },
  { to: "/app/inventory/recipe-costing", label: "Recipe costing" },
  { to: "/app/inventory/suppliers", label: "Suppliers" },
  { to: "/app/inventory/purchase-orders", label: "Purchase orders" },
  { to: "/app/inventory/petty-cash", label: "Petty cash" },
];

export function InventoryLayout() {
  const canView = useCanViewInventory();
  const outletId = useEffectiveOutletId();
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [expiryReportOpen, setExpiryReportOpen] = useState(false);

  const alertsQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.alerts(outletId) : ["inventory", "alerts", "none"],
    queryFn: async () => {
      const res = await api.get<InventoryAlertsResponse>("/inventory/alerts");
      return res.data;
    },
    enabled: Boolean(outletId && canView),
    refetchInterval: 120_000,
  });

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
          <p className="text-body text-muted">You don&apos;t have access to inventory.</p>
        </Card>
      </div>
    );
  }

  const alerts = alertsQuery.data;
  const lowStockAlerts = Array.isArray(alerts?.lowStockAlerts) ? alerts.lowStockAlerts : [];
  const expiryAlerts = Array.isArray(alerts?.expiryAlerts) ? alerts.expiryAlerts : [];
  const alertCount = lowStockAlerts.length + expiryAlerts.length;
  const showBanner = Boolean(alerts && alertCount > 0 && !bannerDismissed);

  return (
    <div className="w-full">
      <header className="mb-6">
        <h1 className="text-title font-semibold text-primary">Inventory</h1>
        <p className="mt-1 text-body text-muted">
          Stock, movements, wastage, recipe costing, suppliers, purchase orders, and petty cash.
        </p>
      </header>

      {showBanner ? (
        <InventoryAlertsBanner
          data={{
            lowStockAlerts,
            expiryAlerts,
          }}
          onDismiss={() => setBannerDismissed(true)}
          onOpenExpiryReport={() => setExpiryReportOpen(true)}
        />
      ) : null}

      {outletId ? (
        <ExpiryReportSlideOver
          outletId={outletId}
          isOpen={expiryReportOpen}
          onClose={() => setExpiryReportOpen(false)}
        />
      ) : null}

      <div className="relative mb-6">
        <div
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-surface to-transparent"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-surface to-transparent"
          aria-hidden
        />
        <nav
          className="-mx-1 flex gap-1 overflow-x-auto border-b border-border pb-px scrollbar-thin"
          aria-label="Inventory sections"
        >
          {tabs.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end === true}
              className={({ isActive }) =>
                cn(
                  "shrink-0 rounded-t-lg px-3 py-2 text-body font-medium transition-colors sm:px-4",
                  isActive
                    ? "border border-b-0 border-border bg-card text-primary"
                    : "text-muted hover:bg-surface/80 hover:text-primary",
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </div>

      <Outlet />
    </div>
  );
}
