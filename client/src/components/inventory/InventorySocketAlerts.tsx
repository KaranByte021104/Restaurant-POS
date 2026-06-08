import { useEffect } from "react";
import { useCanViewInventory } from "../../hooks/useCanViewInventory";
import { emitToast } from "../../lib/toastBus";
import { useOutletSocket } from "../../providers/SocketProvider";

type InventoryAlertPayload = {
  outlet_id?: string;
  kind?: string;
  name?: string;
  currentStock?: number;
  unit?: string;
};

export function InventorySocketAlerts() {
  const socket = useOutletSocket();
  const canView = useCanViewInventory();

  useEffect(() => {
    if (!socket || !canView) return;
    const onAlert = (raw: unknown) => {
      const p = raw as InventoryAlertPayload;
      const name = p.name ?? "Item";
      const u = p.unit ? ` ${p.unit}` : "";
      const qty = p.currentStock != null ? String(p.currentStock) : "—";
      if (p.kind === "restocked") {
        emitToast(`${name} restocked (${qty}${u})`, "info");
        return;
      }
      emitToast(`Low stock alert: ${name} — ${qty}${u} remaining.`, "info");
    };
    socket.on("INVENTORY_ALERT", onAlert);
    return () => {
      socket.off("INVENTORY_ALERT", onAlert);
    };
  }, [socket, canView]);

  return null;
}
