import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Users,
  Warehouse,
} from "lucide-react";
import { useEffectiveOutletId } from "../hooks/useEffectiveOutletId";
import { usePermission } from "../hooks/usePermission";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { getApiErrorMessage } from "../lib/apiErrors";
import { queryKeys } from "../lib/queryKeys";
import { useAuthStore } from "../stores/auth";
import { Avatar } from "./ui/Avatar";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Modal } from "./ui/Modal";
import { MenuSocketSync } from "./MenuSocketSync";
import { OrdersRealtimeSync } from "./orders/OrdersRealtimeSync";
import { InventorySocketAlerts } from "./inventory/InventorySocketAlerts";
import { InventoryOrderSync } from "./inventory/InventoryOrderSync";
import { SocketProvider } from "../providers/SocketProvider";
import { TimeClockControls } from "./TimeClockControls";

type CurrentShift = {
  id: string;
  register_id: string;
  staff_id: string;
  status: string;
  opened_at: string;
  opening_float: number;
  staff_name?: string | null;
  register_name?: string | null;
};

type RegisterRow = { id: string; name: string };

function isOrderDetailPath(pathname: string) {
  return /^\/app\/orders\/(?!new$|active$)[^/]+$/i.test(pathname);
}

function roleLabel(role: string | null | undefined): string {
  if (!role) return "Team member";
  return role
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const nav: Array<{
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}> = [
  { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/app/orders", label: "Floor plan", icon: ShoppingBag, end: true },
  { to: "/app/orders/active", label: "Active orders", icon: ClipboardList },
  { to: "/kitchen", label: "KDS", icon: ChefHat },
  { to: "/app/receipts", label: "Receipts", icon: Receipt },
  { to: "/app/inventory", label: "Inventory", icon: Warehouse },
  { to: "/app/reservations", label: "Reservations", icon: CalendarDays },
  { to: "/app/customers", label: "Customers", icon: Users },
  { to: "/app/reports", label: "Reports", icon: BarChart3 },
  { to: "/app/products", label: "Products", icon: Package },
  { to: "/app/settings/shop", label: "Settings", icon: Settings },
];

import { PreferencesSocketSync } from "./PreferencesSocketSync";

export function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user, outletName, refreshToken, clearAuth } = useAuthStore();
  const effectiveOutletId = useEffectiveOutletId();
  const registerIdJwt = user?.register_id ?? null;

  const canOpenShift = usePermission("canOpenShift");
  const canCloseShift = usePermission("canCloseShift");
  const canTakeOrders = usePermission("canTakeOrders");

  const [shiftMenuOpen, setShiftMenuOpen] = useState(false);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [openFloat, setOpenFloat] = useState("0");
  const [selectedRegisterId, setSelectedRegisterId] = useState("");
  const [closingFloat, setClosingFloat] = useState("0");
  const [closingNotes, setClosingNotes] = useState("");
  const shiftMenuRef = useRef<HTMLDivElement>(null);

  const shiftQuery = useQuery({
    queryKey: queryKeys.shifts.current,
    queryFn: async () => {
      const res = await api.get<CurrentShift | null>("/shifts/current");
      return res.data;
    },
    enabled: Boolean(effectiveOutletId && (canOpenShift || canTakeOrders)),
    retry: false,
  });

  /** Any role with shift permission can open a new shift when none is open. */
  const needsOpenShift = canOpenShift && shiftQuery.isSuccess && shiftQuery.data === null;

  const registersQuery = useQuery({
    queryKey: queryKeys.settings.registers.list,
    queryFn: async () => {
      const res = await api.get<RegisterRow[]>("/settings/registers");
      return res.data;
    },
    enabled: needsOpenShift,
  });

  useEffect(() => {
    const list = registersQuery.data;
    if (!list?.length) return;
    const firstId = list[0]!.id;
    const preferred = registerIdJwt && list.some((r) => r.id === registerIdJwt) ? registerIdJwt : firstId;
    setSelectedRegisterId((cur) => (cur && list.some((r) => r.id === cur) ? cur : preferred));
  }, [registersQuery.data, registerIdJwt]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!shiftMenuRef.current?.contains(e.target as Node)) setShiftMenuOpen(false);
    };
    if (shiftMenuOpen) document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [shiftMenuOpen]);

  const openShiftMutation = useMutation({
    mutationFn: async (body: { register_id: string; opening_float: number }) => {
      await api.post("/shifts/open", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.shifts.current });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
    },
  });

  const closeShiftMutation = useMutation({
    mutationFn: async (body: { register_id: string; closing_float: number; notes?: string }) => {
      await api.post("/shifts/close", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.shifts.current });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
      setCloseModalOpen(false);
      setClosingNotes("");
      setClosingFloat("0");
      setShiftMenuOpen(false);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      if (refreshToken) {
        await api.post("/auth/logout", null, {
          headers: { Authorization: `Bearer ${refreshToken}` },
        });
      }
    },
    onSettled: () => {
      clearAuth();
      queryClient.clear();
      navigate("/login");
    },
  });

  const shift = shiftQuery.data;
  const shiftOpen = Boolean(shift && shift.status === "open");
  const registers = registersQuery.data ?? [];
  const activeRegister = registers.find((r) => r.id === selectedRegisterId) ?? registers[0];

  return (
    <div className="relative flex h-screen min-h-0 min-w-[1024px] overflow-hidden bg-surface">
      {needsOpenShift ? (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-surface p-6">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-xl">
            <h2 className="text-title font-semibold text-primary">Open shift</h2>
            <p className="mt-2 text-body text-muted">
              A shift must be open before you can continue. You are opening on{" "}
              <span className="font-medium text-primary">{outletName ?? "your outlet"}</span>
              {activeRegister ? (
                <>
                  {" "}
                  at <span className="font-medium text-primary">{activeRegister.name}</span>.
                </>
              ) : (
                "."
              )}
            </p>
            {registersQuery.isLoading ? (
              <p className="mt-6 text-body text-muted">Loading registers…</p>
            ) : registers.length === 0 ? (
              <p className="mt-6 text-body text-danger">
                No registers found for this outlet. Add one under Settings → Registers.
              </p>
            ) : (
              <div className="mt-6 space-y-4">
                <label className="flex flex-col gap-1">
                  <span className="text-label uppercase tracking-wide text-muted">Register</span>
                  <select
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    value={selectedRegisterId}
                    onChange={(e) => setSelectedRegisterId(e.target.value)}
                  >
                    {registers.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Input
                  label="Opening float"
                  type="number"
                  min={0}
                  step="0.01"
                  value={openFloat}
                  onChange={(e) => setOpenFloat(e.target.value)}
                />
                {openShiftMutation.isError ? (
                  <p className="text-body text-danger">{getApiErrorMessage(openShiftMutation.error)}</p>
                ) : null}
                <Button
                  type="button"
                  className="w-full"
                  loading={openShiftMutation.isPending}
                  onClick={() => {
                    const n = Number(openFloat);
                    if (!selectedRegisterId || Number.isNaN(n) || n < 0) return;
                    openShiftMutation.mutate({ register_id: selectedRegisterId, opening_float: n });
                  }}
                >
                  Open shift
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {closeModalOpen && shift && canCloseShift ? (
        <Modal
          open
          dismissible
          title="Close shift"
          onClose={() => setCloseModalOpen(false)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setCloseModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                loading={closeShiftMutation.isPending}
                onClick={() => {
                  const n = Number(closingFloat);
                  if (Number.isNaN(n) || n < 0) return;
                  closeShiftMutation.mutate({
                    register_id: shift.register_id,
                    closing_float: n,
                    notes: closingNotes.trim() || undefined,
                  });
                }}
              >
                Close shift
              </Button>
            </>
          }
        >
          <p className="mb-4 text-body text-muted">
            Enter the closing float and optional notes for{" "}
            <span className="font-medium text-primary">{shift.register_name ?? "this register"}</span>.
          </p>
          <div className="flex flex-col gap-3">
            <Input
              label="Closing float"
              type="number"
              min={0}
              step="0.01"
              value={closingFloat}
              onChange={(e) => setClosingFloat(e.target.value)}
            />
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase tracking-wide text-muted">Notes (optional)</span>
              <textarea
                className="min-h-[5rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent"
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                maxLength={500}
              />
            </label>
            {closeShiftMutation.isError ? (
              <p className="text-body text-danger">
                {getApiErrorMessage(closeShiftMutation.error)}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}

      <nav
        className="flex w-nav shrink-0 flex-col items-center gap-1 border-r border-border bg-card py-3"
        style={{ width: "var(--app-nav-width)" }}
      >
        {nav.map(({ to, label, icon: Icon, end }) => {
          const settingsActive = to === "/app/settings/shop" && location.pathname.startsWith("/app/settings");
          const floorExact = to === "/app/orders" && location.pathname === "/app/orders";
          const activeOrdersNav =
            to === "/app/orders/active" &&
            (location.pathname === "/app/orders/active" || isOrderDetailPath(location.pathname));
          const inventoryActive = to === "/app/inventory" && location.pathname.startsWith("/app/inventory");
          const kdsActive = to === "/kitchen" && location.pathname.startsWith("/kitchen");

          const openKds = async () => {
            if (window.electron?.openKdsWindow) {
              await window.electron.openKdsWindow();
              return;
            }
            navigate("/kitchen");
          };

          if (to === "/kitchen") {
            const on = kdsActive;
            return (
              <button
                key={to}
                type="button"
                title={label}
                onClick={() => void openKds()}
                className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                  on
                    ? "bg-accent/15 text-accent ring-1 ring-inset ring-accent/30"
                    : "text-muted hover:bg-surface hover:text-primary"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                <span className="sr-only">{label}</span>
              </button>
            );
          }
          return (
            <NavLink
              key={to}
              to={to}
              end={end === true}
              title={label}
              className={({ isActive }) => {
                const on =
                  settingsActive ||
                  inventoryActive ||
                  activeOrdersNav ||
                  kdsActive ||
                  (to === "/app/orders" ? floorExact : isActive);
                return `flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                  on ? "bg-accent/15 text-accent ring-1 ring-inset ring-accent/30" : "text-muted hover:bg-surface hover:text-primary"
                }`;
              }}
            >
              <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
              <span className="sr-only">{label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header
          className="flex h-topbar shrink-0 items-center justify-between border-b border-border bg-card px-4"
          style={{ height: "var(--app-topbar-height)" }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span
              className={cn(
                "truncate text-heading font-medium text-primary",
              )}
            >
              {outletName ?? "Outlet"}
            </span>
            <TimeClockControls />
          </div>
          <div className="flex items-center gap-3">
            {canOpenShift ? (
              <div className="relative" ref={shiftMenuRef}>
                <button
                  type="button"
                  className="inline-flex"
                  disabled={!shiftOpen}
                  onClick={() => shiftOpen && setShiftMenuOpen((o) => !o)}
                  title={shiftOpen ? "Shift details" : undefined}
                >
                  <Badge variant={shiftOpen ? "success" : "neutral"}>
                    {shiftQuery.isLoading ? "Shift…" : shiftOpen ? "Shift open" : "Shift closed"}
                  </Badge>
                </button>
                {shiftMenuOpen && shiftOpen && shift ? (
                  <div className="absolute right-0 z-[150] mt-2 w-72 rounded-xl border border-border bg-card p-4 shadow-soft">
                    <p className="text-body text-primary">
                      <span className="text-muted">Staff:</span> {shift.staff_name ?? "—"}
                    </p>
                    <p className="mt-2 text-body text-primary">
                      <span className="text-muted">Opening float:</span> {shift.opening_float.toFixed(2)}
                    </p>
                    <p className="mt-2 text-body text-primary">
                      <span className="text-muted">Opened:</span>{" "}
                      {formatDistanceToNow(parseISO(shift.opened_at), { addSuffix: true })}
                    </p>
                    {canCloseShift ? (
                      <Button
                        type="button"
                        className="mt-4 w-full"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setShiftMenuOpen(false);
                          setCloseModalOpen(true);
                        }}
                      >
                        Close shift
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <Badge variant="neutral" title="Shift open/close is not available for this role">
                Shift n/a
              </Badge>
            )}
            <div className="h-6 w-px bg-border" aria-hidden />
            <div className="flex items-center gap-2">
              <Avatar name={user?.name ?? "User"} />
              <div className="min-w-0">
                <p className="max-w-[10rem] truncate text-body font-medium text-primary">{user?.name ?? "—"}</p>
                <p className="max-w-[10rem] truncate text-label text-muted">{roleLabel(user?.role)}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => logoutMutation.mutate()}
              loading={logoutMutation.isPending}
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-auto bg-surface p-4">
          <SocketProvider>
            <PreferencesSocketSync />
            <MenuSocketSync />
            <OrdersRealtimeSync />
            <InventorySocketAlerts />
            <InventoryOrderSync />
            <Outlet />
          </SocketProvider>
        </main>
      </div>
    </div>
  );
}
