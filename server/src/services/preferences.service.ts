/**
 * Single authorised read path for `OutletPreferences` in the backend.
 *
 * Services that must use `getOutletPreferences` (not Prisma on this model directly):
 * - `order.service` — duplicate order window
 * - `order-billing.service` — discount manager policy on bill preview / discounts
 * - `payment.service` — tip attribution and related prefs
 * - `billingService` — (no longer includes preferences in order query; callers use this helper when needed)
 *
 * Invalidate `invalidateOutletPreferencesCache` from:
 * - `PATCH /settings/preferences`
 * - `outlet.service` when `timezone` changes (Sprint 15)
 *
 * Future sprints: loyalty engine, KOT scheduling, receipt templates — import from here.
 */

import type { OutletPreferences as SharedOutletPreferences } from "@pos/shared";
import type { FastifyInstance } from "fastify";
import type { OutletPreferences as PrismaOutletPreferences } from "@prisma/client";
import { Prisma } from "@prisma/client";

const PREFS_CACHE_PREFIX = "prefs:";
const PREFS_TTL_SECONDS = 10 * 60;

function cacheKey(outletId: string): string {
  return `${PREFS_CACHE_PREFIX}${outletId}`;
}

export function prismaRowToShared(row: PrismaOutletPreferences): SharedOutletPreferences {
  return {
    id: row.id,
    outletId: row.outletId,
    enableKot: row.enableKot,
    enableKotPrint: row.enableKotPrint,
    autoAcceptOnlineOrders: row.autoAcceptOnlineOrders,
    defaultTaxInclusive: row.defaultTaxInclusive,
    dayCloseReminderHour: row.dayCloseReminderHour,
    activeDays: row.activeDays,
    duplicateOrderWindowMinutes: row.duplicateOrderWindowMinutes,
    discountRequiresManager: row.discountRequiresManager,
    discountManagerThresholdPercent: Number(row.discountManagerThresholdPercent),
    tipEnabled: row.tipEnabled,
    tipAttribution: row.tipAttribution,
    receiptFooterText: row.receiptFooterText,
    loyaltyEnabled: row.loyaltyEnabled,
    loyaltyEarnRate: row.loyaltyEarnRate != null ? Number(row.loyaltyEarnRate) : null,
    loyaltyRedeemRate: row.loyaltyRedeemRate != null ? Number(row.loyaltyRedeemRate) : null,
    loyaltyMinRedeem: Number(row.loyaltyMinRedeem),
    configJson: row.configJson ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

type PrefsJson = Record<string, unknown>;

function prefsToJson(row: PrismaOutletPreferences): PrefsJson {
  return {
    ...row,
    discountManagerThresholdPercent: row.discountManagerThresholdPercent.toString(),
    loyaltyEarnRate: row.loyaltyEarnRate?.toString() ?? null,
    loyaltyRedeemRate: row.loyaltyRedeemRate?.toString() ?? null,
    loyaltyMinRedeem: row.loyaltyMinRedeem.toString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function prefsFromJson(x: PrefsJson): PrismaOutletPreferences {
  return {
    ...(x as object),
    createdAt: new Date(x.createdAt as string),
    updatedAt: new Date(x.updatedAt as string),
    discountManagerThresholdPercent: new Prisma.Decimal(String(x.discountManagerThresholdPercent)),
    loyaltyEarnRate:
      x.loyaltyEarnRate != null ? new Prisma.Decimal(String(x.loyaltyEarnRate)) : null,
    loyaltyRedeemRate:
      x.loyaltyRedeemRate != null ? new Prisma.Decimal(String(x.loyaltyRedeemRate)) : null,
    loyaltyMinRedeem: new Prisma.Decimal(String(x.loyaltyMinRedeem)),
  } as PrismaOutletPreferences;
}

/** Full Prisma row including `kitchenPin` (server-only). */
export async function getOutletPreferences(
  app: FastifyInstance,
  outletId: string,
): Promise<PrismaOutletPreferences | null> {
  try {
    const raw = await app.redis.get(cacheKey(outletId));
    if (raw) {
      const parsed = JSON.parse(raw) as PrefsJson;
      if (parsed?.outletId === outletId) {
        return prefsFromJson(parsed);
      }
    }
  } catch {
    // Redis miss or parse error — load from DB
  }

  const row = await app.prisma.outletPreferences.findUnique({
    where: { outletId },
  });
  if (!row) return null;

  try {
    await app.redis.set(cacheKey(outletId), JSON.stringify(prefsToJson(row)), "EX", PREFS_TTL_SECONDS);
  } catch {
    // ignore cache write failures
  }

  return row;
}

/** Same as `getOutletPreferences` but returns shared-package shape (no secrets). */
export async function getOutletPreferencesShared(
  app: FastifyInstance,
  outletId: string,
): Promise<SharedOutletPreferences | null> {
  const row = await getOutletPreferences(app, outletId);
  return row ? prismaRowToShared(row) : null;
}

export async function invalidateOutletPreferencesCache(app: FastifyInstance, outletId: string): Promise<void> {
  try {
    await app.redis.del(cacheKey(outletId));
  } catch {
    /* ignore */
  }
}
