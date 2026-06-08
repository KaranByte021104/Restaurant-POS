import { Prisma, type OrderType, type PromoRule } from "@prisma/client";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";
import { syncOrderMoneyFromLines } from "./order-lifecycle.service";

function capDiscount(amount: Prisma.Decimal, lineTotal: Prisma.Decimal): Prisma.Decimal {
  return amount.greaterThan(lineTotal) ? lineTotal : amount;
}

function parseHHMM(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return -1;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return -1;
  return h * 60 + min;
}

function isDateRangeOk(rule: PromoRule, now: Date, tz: string): boolean {
  const todayStr = formatInTimeZone(now, tz, "yyyy-MM-dd");
  if (rule.effectiveFrom) {
    const fromStr = formatInTimeZone(rule.effectiveFrom, tz, "yyyy-MM-dd");
    if (todayStr < fromStr) return false;
  }
  if (rule.effectiveUntil) {
    const untilStr = formatInTimeZone(rule.effectiveUntil, tz, "yyyy-MM-dd");
    if (todayStr > untilStr) return false;
  }
  return true;
}

function isTimeWindowOk(rule: PromoRule, now: Date, tz: string): boolean {
  if (rule.ruleType === "day_based") return true;
  if (!rule.startTime || !rule.endTime) return false;
  const startM = parseHHMM(rule.startTime);
  const endM = parseHHMM(rule.endTime);
  if (startM < 0 || endM < 0) return false;
  const local = toZonedTime(now, tz);
  const mins = local.getHours() * 60 + local.getMinutes();
  return mins >= startM && mins <= endM;
}

function isRuleApplicable(rule: PromoRule, orderType: OrderType, now: Date, tz: string): boolean {
  if (rule.status !== "active") return false;
  if (rule.serviceModeRestriction.includes(orderType)) return false;
  if (!isDateRangeOk(rule, now, tz)) return false;

  const local = toZonedTime(now, tz);
  const dow = local.getDay();
  if (!rule.activeDays.includes(dow)) return false;

  return isTimeWindowOk(rule, now, tz);
}

function itemMatchesRule(
  rule: PromoRule,
  menuItemId: string,
  categoryId: string | null,
): boolean {
  if (rule.appliesTo === "all_items") return true;
  if (rule.appliesTo === "category") {
    return categoryId != null && rule.categoryIds.includes(categoryId);
  }
  return rule.itemIds.includes(menuItemId);
}

function discountForLine(rule: PromoRule, lineTotal: Prisma.Decimal, quantity: number): Prisma.Decimal {
  if (rule.discountType === "percentage") {
    const raw = lineTotal.mul(rule.discountValue).div(100);
    return capDiscount(raw, lineTotal);
  }
  const raw = new Prisma.Decimal(rule.discountValue).mul(quantity);
  return capDiscount(raw, lineTotal);
}

/** One order-level discount on the sum of line totals that match the rule (not multiplied per line). */
function discountForOrderOnce(rule: PromoRule, sumEligibleLines: Prisma.Decimal): Prisma.Decimal {
  if (sumEligibleLines.lessThanOrEqualTo(0)) return new Prisma.Decimal(0);
  if (rule.discountType === "percentage") {
    const raw = sumEligibleLines.mul(rule.discountValue).div(100);
    return capDiscount(raw, sumEligibleLines);
  }
  const raw = new Prisma.Decimal(rule.discountValue);
  return capDiscount(raw, sumEligibleLines);
}

export type PromoApplySummary = { promoRuleId: string; name: string; amount: number };

/**
 * Idempotent promo application: clears prior promo discounts, recomputes, updates money.
 * Staff must have selected rules on the order. `order_once` rules create a single order-level row;
 * `per_line` rules compete per line for the best discount on each line.
 */
export async function applyPromoRulesInTransaction(
  tx: Prisma.TransactionClient,
  params: {
    orderId: string;
    orderType: OrderType;
    outletTimezone: string;
    rules: PromoRule[];
    staffSelectedPromoRuleIds?: string[];
    at?: Date;
  },
): Promise<PromoApplySummary[]> {
  const { orderId, orderType, outletTimezone, rules } = params;
  const staffPickSet = new Set(params.staffSelectedPromoRuleIds ?? []);
  const at = params.at ?? new Date();

  await tx.orderDiscount.deleteMany({
    where: { orderId, promoRuleId: { not: null } },
  });
  await tx.orderItem.updateMany({
    where: { orderId, isActive: true },
    data: { promoDiscountAmount: new Prisma.Decimal(0) },
  });

  const applicable = rules
    .filter((r) => isRuleApplicable(r, orderType, at, outletTimezone))
    .filter((r) => staffPickSet.has(r.id));
  if (applicable.length === 0) {
    await syncOrderMoneyFromLines(tx, orderId);
    return [];
  }

  const items = await tx.orderItem.findMany({
    where: { orderId, isActive: true },
    include: { menuItem: { select: { categoryId: true } } },
  });

  const perLineRules = applicable.filter((r) => r.applyMode === "per_line");
  const orderOnceRules = applicable.filter((r) => r.applyMode === "order_once");

  const totalsByRule = new Map<string, { name: string; sum: Prisma.Decimal }>();

  type Best = { rule: PromoRule; amount: Prisma.Decimal };
  const bestByItem = new Map<string, Best>();

  for (const it of items) {
    const catId = it.menuItem.categoryId;
    for (const rule of perLineRules) {
      if (!itemMatchesRule(rule, it.menuItemId, catId)) continue;
      const amt = discountForLine(rule, it.lineTotal, it.quantity);
      if (amt.lessThanOrEqualTo(0)) continue;
      const prev = bestByItem.get(it.id);
      if (!prev || amt.greaterThan(prev.amount)) {
        bestByItem.set(it.id, { rule, amount: amt });
      }
    }
  }

  for (const it of items) {
    const win = bestByItem.get(it.id);
    if (!win) continue;

    await tx.orderDiscount.create({
      data: {
        orderId,
        promoRuleId: win.rule.id,
        label: `Promo: ${win.rule.name}`,
        amount: win.amount,
        scope: "item_level",
        orderItemId: it.id,
        discountType: win.rule.discountType,
        discountValue: win.rule.discountValue,
        authorizedById: null,
      },
    });

    await tx.orderItem.update({
      where: { id: it.id },
      data: { promoDiscountAmount: win.amount },
    });

    const agg = totalsByRule.get(win.rule.id) ?? { name: win.rule.name, sum: new Prisma.Decimal(0) };
    agg.sum = agg.sum.add(win.amount);
    totalsByRule.set(win.rule.id, agg);
  }

  for (const rule of orderOnceRules) {
    let sumEligible = new Prisma.Decimal(0);
    for (const it of items) {
      const catId = it.menuItem.categoryId;
      if (!itemMatchesRule(rule, it.menuItemId, catId)) continue;
      sumEligible = sumEligible.add(it.lineTotal);
    }
    const amount = discountForOrderOnce(rule, sumEligible);
    if (amount.lessThanOrEqualTo(0)) continue;

    await tx.orderDiscount.create({
      data: {
        orderId,
        promoRuleId: rule.id,
        label: `Promo: ${rule.name}`,
        amount,
        scope: "order_level",
        orderItemId: null,
        discountType: rule.discountType,
        discountValue: rule.discountValue,
        authorizedById: null,
      },
    });

    totalsByRule.set(rule.id, { name: rule.name, sum: amount });
  }

  await syncOrderMoneyFromLines(tx, orderId);

  return [...totalsByRule.entries()].map(([promoRuleId, v]) => ({
    promoRuleId,
    name: v.name,
    amount: Number(v.sum),
  }));
}
