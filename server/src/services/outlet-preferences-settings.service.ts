import type { TipAttribution } from "@prisma/client";
import { enqueueLoyaltyResetJob } from "../jobs/loyalty-reset.job.js";
import { emitAdditionalChargesUpdated, emitOutletPreferencesUpdated } from "./preferences-socket.service.js";
import type { FastifyInstance, JwtUser } from "fastify";
import { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service.js";
import {
  getOutletPreferences,
  invalidateOutletPreferencesCache,
  prismaRowToShared,
} from "./preferences.service.js";

/** KOT / receipt / loyalty / discounts / tips — grouped in service only (single Prisma update). */
export async function getSettingsPreferences(app: FastifyInstance, user: JwtUser) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const [row, outletRow] = await Promise.all([
    getOutletPreferences(app, user.outlet_id),
    app.prisma.outlet.findFirst({
      where: { id: user.outlet_id, merchantId: user.merchant_id, isActive: true },
      select: { billPrefix: true },
    }),
  ]);
  if (!row) throw new NotFoundError("Preferences not found for this outlet");

  const shared = prismaRowToShared(row);
  const cj = (row.configJson as Record<string, unknown> | null) ?? {};
  const receiptFormatRaw = cj.receiptFormat;
  const receiptFormat =
    receiptFormatRaw === "digital" || receiptFormatRaw === "both" || receiptFormatRaw === "print"
      ? receiptFormatRaw
      : "print";
  const inventoryEnabled = cj.inventoryEnabled === true;
  let defaultReservationSlotMinutes = 60;
  if (typeof cj.defaultReservationSlotMinutes === "number" && Number.isFinite(cj.defaultReservationSlotMinutes)) {
    defaultReservationSlotMinutes = Math.min(1440, Math.max(5, Math.round(cj.defaultReservationSlotMinutes)));
  }

  return {
    ...shared,
    kitchen_pin_configured: Boolean(row.kitchenPin),
    billPrefix: outletRow?.billPrefix ?? "INV",
    receiptFormat,
    inventoryEnabled,
    defaultReservationSlotMinutes,
  };
}

export async function patchSettingsPreferences(
  app: FastifyInstance,
  user: JwtUser,
  body: Record<string, unknown>,
) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");
  if (user.role !== "owner" && user.role !== "manager") {
    throw new ForbiddenError("Only owner or manager can update preferences");
  }

  const existing = await getOutletPreferences(app, user.outlet_id);
  if (!existing) throw new NotFoundError("Preferences not found for this outlet");

  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const data: Record<string, unknown> = {};

  const set = (key: string, col: string, value: unknown, transform?: (v: unknown) => unknown) => {
    if (value === undefined) return;
    const prev = (existing as Record<string, unknown>)[col];
    const next = transform ? transform(value) : value;
    if (next === undefined) return;
    before[col] = prev;
    after[col] = next;
    data[col] = next;
  };

  // —— KOT / kitchen
  set("enableKot", "enableKot", body.enableKot, (v) => Boolean(v));
  set("enableKotPrint", "enableKotPrint", body.enableKotPrint, (v) => Boolean(v));
  // —— Orders / ops
  set(
    "duplicateOrderWindowMinutes",
    "duplicateOrderWindowMinutes",
    body.duplicateOrderWindowMinutes,
    (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 60) {
        throw new ValidationError("duplicateOrderWindowMinutes must be between 1 and 60.");
      }
      return n;
    },
  );
  set("autoAcceptOnlineOrders", "autoAcceptOnlineOrders", body.autoAcceptOnlineOrders, (v) => Boolean(v));
  set("dayCloseReminderHour", "dayCloseReminderHour", body.dayCloseReminderHour, (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 23) throw new ValidationError("dayCloseReminderHour must be 0–23.");
    return n;
  });
  set("activeDays", "activeDays", body.activeDays, (v) => {
    if (!Array.isArray(v)) throw new ValidationError("activeDays must be an array of weekday numbers.");
    return v.map((x) => Number(x));
  });
  // —— Tax / pricing display
  set("defaultTaxInclusive", "defaultTaxInclusive", body.defaultTaxInclusive, (v) => Boolean(v));
  // —— Discount policy
  set("discountRequiresManager", "discountRequiresManager", body.discountRequiresManager, (v) => Boolean(v));
  set(
    "discountManagerThresholdPercent",
    "discountManagerThresholdPercent",
    body.discountManagerThresholdPercent,
    (v) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        throw new ValidationError("discountManagerThreshold must be between 0 and 100.");
      }
      return new Prisma.Decimal(n);
    },
  );
  // —— Tips
  set("tipEnabled", "tipEnabled", body.tipEnabled, (v) => Boolean(v));
  set("tipAttribution", "tipAttribution", body.tipAttribution, (v) => {
    const s = String(v);
    if (s !== "pooled" && s !== "staff_attributed") {
      throw new ValidationError("tipAttribution must be pooled or staff_attributed.");
    }
    return s as TipAttribution;
  });
  // —— Receipt
  set("receiptFooterText", "receiptFooterText", body.receiptFooterText, (v) =>
    v === null || v === "" ? null : String(v),
  );
  // —— Loyalty
  set("loyaltyEnabled", "loyaltyEnabled", body.loyaltyEnabled, (v) => Boolean(v));
  set("loyaltyEarnRate", "loyaltyEarnRate", body.loyaltyEarnRate, (v) =>
    v === null || v === undefined ? null : new Prisma.Decimal(Number(v)),
  );
  set("loyaltyRedeemRate", "loyaltyRedeemRate", body.loyaltyRedeemRate, (v) =>
    v === null || v === undefined ? null : new Prisma.Decimal(Number(v)),
  );
  set("loyaltyMinRedeem", "loyaltyMinRedeem", body.loyaltyMinRedeem, (v) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new ValidationError("loyaltyMinRedeem must be >= 0.");
    return new Prisma.Decimal(n);
  });
  if (body.configJson !== undefined) {
    before.configJson = existing.configJson;
    const nextJson =
      body.configJson === null ? Prisma.JsonNull : (body.configJson as Prisma.InputJsonValue);
    after.configJson = nextJson;
    data.configJson = nextJson;
  }

  /** Sprint 15 UI — merged into `configJson` without replacing the whole document. */
  const mergeConfigJson = () => {
    const cur = (existing.configJson as Record<string, unknown> | null) ?? {};
    return { ...cur } as Record<string, unknown>;
  };

  let nextConfig: Record<string, unknown> | null = null;
  const touchConfig = () => {
    if (!nextConfig) nextConfig = mergeConfigJson();
  };

  if (body.receiptFormat !== undefined) {
    const s = String(body.receiptFormat);
    if (s !== "print" && s !== "digital" && s !== "both") {
      throw new ValidationError("receiptFormat must be print, digital, or both.");
    }
    touchConfig();
    nextConfig!.receiptFormat = s;
  }
  if (body.inventoryEnabled !== undefined) {
    touchConfig();
    nextConfig!.inventoryEnabled = Boolean(body.inventoryEnabled);
  }
  if (body.defaultReservationSlotMinutes !== undefined) {
    const n = Number(body.defaultReservationSlotMinutes);
    if (!Number.isInteger(n) || n < 5 || n > 1440) {
      throw new ValidationError("defaultReservationSlotMinutes must be an integer from 5 to 1440.");
    }
    touchConfig();
    nextConfig!.defaultReservationSlotMinutes = n;
  }

  if (nextConfig && body.configJson === undefined) {
    before.configJson = existing.configJson;
    after.configJson = nextConfig;
    data.configJson = nextConfig as Prisma.InputJsonValue;
  }

  let billPrefixNext: string | undefined;
  if (body.billPrefix !== undefined) {
    const s = String(body.billPrefix).trim();
    if (!s) throw new ValidationError("billPrefix cannot be empty.");
    billPrefixNext = s.slice(0, 40);
    before.billPrefix = (
      await app.prisma.outlet.findFirst({
        where: { id: user.outlet_id, merchantId: user.merchant_id },
        select: { billPrefix: true },
      })
    )?.billPrefix;
    after.billPrefix = billPrefixNext;
  }

  const nextLoyaltyEnabled =
    data.loyaltyEnabled !== undefined ? Boolean(data.loyaltyEnabled) : existing.loyaltyEnabled;
  const nextEarn =
    data.loyaltyEarnRate !== undefined ? data.loyaltyEarnRate : existing.loyaltyEarnRate;
  const nextRedeem =
    data.loyaltyRedeemRate !== undefined ? data.loyaltyRedeemRate : existing.loyaltyRedeemRate;

  if (nextLoyaltyEnabled) {
    const er = nextEarn != null ? Number(nextEarn) : NaN;
    const rr = nextRedeem != null ? Number(nextRedeem) : NaN;
    if (!(er > 0)) throw new ValidationError("loyaltyEarnRate must be > 0 when loyalty is enabled.");
    if (!(rr > 0)) throw new ValidationError("loyaltyRedeemRate must be > 0 when loyalty is enabled.");
  }

  if (Object.keys(data).length === 0 && billPrefixNext === undefined) {
    return getSettingsPreferences(app, user);
  }

  await app.prisma.$transaction(async (tx) => {
    if (billPrefixNext !== undefined) {
      await tx.outlet.update({
        where: { id: user.outlet_id! },
        data: { billPrefix: billPrefixNext },
      });
    }
    if (Object.keys(data).length > 0) {
      await tx.outletPreferences.update({
        where: { outletId: user.outlet_id! },
        data: data as object,
      });
    }
  });

  await invalidateOutletPreferencesCache(app, user.outlet_id);

  if (data.applyServiceCharge !== undefined || data.serviceChargePercent !== undefined) {
    emitAdditionalChargesUpdated(user.outlet_id);
  }
  
  // Fix 8: Global audit for socket emissions
  const nextPrefs = await getSettingsPreferences(app, user);
  emitOutletPreferencesUpdated(user.outlet_id, nextPrefs);

  if (existing.loyaltyEnabled === true && data.loyaltyEnabled === false) {
    await enqueueLoyaltyResetJob(app, user.merchant_id);
  }

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "settings",
    action: "outlet_preferences_updated",
    entityId: user.outlet_id,
    metadata: {
      before,
      after,
      fields: [...Object.keys(data), ...(billPrefixNext !== undefined ? ["billPrefix"] : [])],
    },
  });

  return getSettingsPreferences(app, user);
}
