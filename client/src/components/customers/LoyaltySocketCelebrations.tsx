import { useEffect } from "react";
import { celebrate } from "../../lib/toastBus";
import { useOutletSocket } from "../../providers/SocketProvider";

type TierUpgradePayload = {
  customer_name?: string;
  new_tier?: string;
  message?: string;
};

export function LoyaltySocketCelebrations() {
  const socket = useOutletSocket();

  useEffect(() => {
    if (!socket) return;
    const onTier = (raw: unknown) => {
      const p = raw as TierUpgradePayload;
      const name = p.customer_name ?? "Customer";
      const tier = p.new_tier ?? "new";
      celebrate(`🎉 ${name} just reached ${tier} tier!`);
    };
    socket.on("LOYALTY_TIER_UPGRADED", onTier);
    return () => {
      socket.off("LOYALTY_TIER_UPGRADED", onTier);
    };
  }, [socket]);

  return null;
}
