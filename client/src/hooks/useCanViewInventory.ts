import { usePermission } from "./usePermission";

/** Inventory UI + socket alerts: explicit flag, or full outlet management (legacy merchants). */
export function useCanViewInventory(): boolean {
  const explicit = usePermission("can_view_inventory");
  const outletAdmin = usePermission("canManageOutlets");
  return explicit || outletAdmin;
}
