import type { CSSProperties } from "react";

export const LOYALTY_TIER_STYLES: Record<string, string> = {
  Bronze: "bg-amber-100 text-amber-900 border border-amber-300",
  Silver: "bg-slate-100 text-slate-800 border border-slate-300",
  Gold: "bg-yellow-100 text-yellow-900 border border-yellow-300",
  Platinum: "bg-purple-100 text-purple-900 border border-purple-300",
};

export function loyaltyTierClass(tier?: string | null) {
  if (!tier) return "bg-surface text-muted border border-border";
  return LOYALTY_TIER_STYLES[tier] ?? "bg-surface text-muted border border-border";
}

export function loyaltyTierBadgeStyle(colorHex?: string | null): CSSProperties | undefined {
  if (!colorHex) return undefined;
  return {
    borderColor: colorHex,
    color: colorHex,
    backgroundColor: `${colorHex}22`,
  };
}
