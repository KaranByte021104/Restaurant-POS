import { NavLink, Outlet } from "react-router-dom";
import { cn } from "../../lib/cn";

const links = [
  { to: "/app/settings/shop", label: "Shop" },
  { to: "/app/settings/outlets", label: "Outlets" },
  { to: "/app/settings/registers", label: "Registers" },
  { to: "/app/settings/tables", label: "Tables" },
  { to: "/app/settings/taxes", label: "Taxes" },
  { to: "/app/settings/staff", label: "Staff" },
  { to: "/app/settings/additional-charges", label: "Additional Charges" },
  { to: "/app/settings/promo-rules", label: "Promo Rules" },
  { to: "/app/settings/custom-fields", label: "Custom Fields" },
  { to: "/app/settings/preferences", label: "Preferences" },
  { to: "/app/settings/permissions", label: "Permissions" },
] as const;

export function SettingsLayout() {
  return (
    <div className="flex min-h-[calc(100vh-var(--app-topbar-height)-3rem)] gap-8">
      <aside className="w-44 shrink-0 border-r border-border pr-4">
        <nav className="flex flex-col gap-1" aria-label="Settings sections">
          {links.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "rounded-md px-2 py-1.5 text-body transition-colors",
                  isActive ? "font-medium text-accent" : "text-muted hover:bg-surface hover:text-primary",
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
