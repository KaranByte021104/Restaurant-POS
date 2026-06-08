import {
  Prisma,
  type OrderType,
  type PromoAppliesTo,
  type PromoApplyMode,
  type PromoRule,
  type PromoRuleType,
} from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { JwtUser } from "fastify";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service.js";
import { resolveStaffId } from "./staff-order-context.service.js";
import { emitPromoRulesUpdated } from "./preferences-socket.service.js";

const PROMO_CACHE_TTL_SECONDS = 600;

export function promoRulesCacheKey(outletId: string) {
  return `promo:rules:${outletId}`;
}

export async function invalidatePromoRulesCache(app: FastifyInstance, outletId: string) {
  try {
    await app.redis.del(promoRulesCacheKey(outletId));
  } catch {
    /* optional redis */
  }
}

function assertActiveDays(days: number[]) {
  if (days.length === 0) throw new ValidationError("activeDays must include at least one weekday code.");
  const set = new Set(days);
  if (set.size !== days.length) throw new ValidationError("activeDays must not contain duplicates.");
  for (const d of days) {
    if (!Number.isInteger(d) || d < 0 || d > 6) {
      throw new ValidationError("activeDays must be integers from 0 (Sunday) through 6 (Saturday).");
    }
  }
}

function assertTimeOrder(start: string, end: string) {
  const sm = parseHHMM(start);
  const em = parseHHMM(end);
  if (em <= sm) throw new ValidationError("endTime must be after startTime.");
}

function parseHHMM(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) throw new ValidationError("Time must be in HH:mm format.");
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) throw new ValidationError("Invalid time.");
  return h * 60 + min;
}

async function validatePromoPayload(
  prisma: FastifyInstance["prisma"],
  outletId: string,
  data: {
    ruleType: PromoRuleType;
    activeDays: number[];
    startTime: string | null | undefined;
    endTime: string | null | undefined;
    appliesTo: PromoAppliesTo;
    categoryIds: string[];
    itemIds: string[];
    discountType: "percentage" | "flat";
    discountValue: number;
    effectiveFrom: Date | null | undefined;
    effectiveUntil: Date | null | undefined;
  },
) {
  assertActiveDays(data.activeDays);

  if (data.ruleType === "time_based" || data.ruleType === "combined") {
    if (!data.startTime || !data.endTime) {
      throw new ValidationError("startTime and endTime are required for time_based and combined rules.");
    }
    assertTimeOrder(data.startTime, data.endTime);
  }

  if (data.appliesTo === "category") {
    if (data.categoryIds.length === 0) {
      throw new ValidationError("categoryIds is required when appliesTo is category.");
    }
    const n = await prisma.menuCategory.count({
      where: { id: { in: data.categoryIds }, outletId, isActive: true },
    });
    if (n !== data.categoryIds.length) throw new ValidationError("One or more categoryIds are invalid for this outlet.");
  }

  if (data.appliesTo === "specific_items") {
    if (data.itemIds.length === 0) {
      throw new ValidationError("itemIds is required when appliesTo is specific_items.");
    }
    const n = await prisma.menuItem.count({
      where: { id: { in: data.itemIds }, outletId, isActive: true },
    });
    if (n !== data.itemIds.length) throw new ValidationError("One or more itemIds are invalid for this outlet.");
  }

  if (data.discountValue <= 0) throw new ValidationError("discountValue must be greater than 0.");
  if (data.discountType === "percentage" && data.discountValue > 100) {
    throw new ValidationError("Percentage discount cannot exceed 100.");
  }

  const from = data.effectiveFrom ?? null;
  const until = data.effectiveUntil ?? null;
  if (until && from && until < from) {
    throw new ValidationError("effectiveUntil must be on or after effectiveFrom.");
  }
  if (until && !from) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    if (until < startOfToday) {
      throw new ValidationError("effectiveUntil must be after today when effectiveFrom is open-ended.");
    }
  }
}

function serializePromoRule(r: {
  id: string;
  outletId: string;
  name: string;
  ruleType: PromoRuleType;
  activeDays: number[];
  startTime: string | null;
  endTime: string | null;
  appliesTo: PromoAppliesTo;
  categoryIds: string[];
  itemIds: string[];
  discountType: "percentage" | "flat";
  discountValue: Prisma.Decimal;
  serviceModeRestriction: OrderType[];
  effectiveFrom: Date | null;
  effectiveUntil: Date | null;
  status: "active" | "inactive";
  applyMode: PromoApplyMode;
  staffOptInAtOrder: boolean;
}) {
  return {
    id: r.id,
    name: r.name,
    ruleType: r.ruleType,
    activeDays: r.activeDays,
    startTime: r.startTime,
    endTime: r.endTime,
    appliesTo: r.appliesTo,
    categoryIds: r.categoryIds,
    itemIds: r.itemIds,
    discountType: r.discountType,
    discountValue: Number(r.discountValue),
    serviceModeRestriction: r.serviceModeRestriction,
    effectiveFrom: r.effectiveFrom?.toISOString() ?? null,
    effectiveUntil: r.effectiveUntil?.toISOString() ?? null,
    status: r.status,
    applyMode: r.applyMode,
    staffOptInAtOrder: r.staffOptInAtOrder,
  };
}

function promoRuleFromCacheEntry(outletId: string, s: ReturnType<typeof serializePromoRule>): PromoRule {
  return {
    id: s.id,
    outletId,
    name: s.name,
    ruleType: s.ruleType,
    activeDays: s.activeDays,
    startTime: s.startTime,
    endTime: s.endTime,
    appliesTo: s.appliesTo,
    categoryIds: s.categoryIds,
    itemIds: s.itemIds,
    discountType: s.discountType,
    discountValue: new Prisma.Decimal(s.discountValue),
    serviceModeRestriction: s.serviceModeRestriction,
    effectiveFrom: s.effectiveFrom ? new Date(s.effectiveFrom) : null,
    effectiveUntil: s.effectiveUntil ? new Date(s.effectiveUntil) : null,
    status: s.status,
    applyMode: (s as { applyMode?: PromoApplyMode }).applyMode === "order_once" ? "order_once" : "per_line",
    staffOptInAtOrder: s.staffOptInAtOrder ?? false,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

async function refreshPromoRulesCache(app: FastifyInstance, outletId: string) {
  const rows = await app.prisma.promoRule.findMany({
    where: { outletId },
    orderBy: { createdAt: "desc" },
  });
  const payload = rows.map(serializePromoRule);
  try {
    await app.redis.set(promoRulesCacheKey(outletId), JSON.stringify(payload), "EX", PROMO_CACHE_TTL_SECONDS);
  } catch {
    /* optional redis */
  }
  return rows;
}

export async function listPromoRulesCached(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const key = promoRulesCacheKey(outletId);
  let rules: ReturnType<typeof serializePromoRule>[];
  try {
    const raw = await app.redis.get(key);
    if (raw) rules = JSON.parse(raw);
    else rules = (await refreshPromoRulesCache(app, outletId)).map(serializePromoRule);
  } catch {
    rules = (await refreshPromoRulesCache(app, outletId)).map(serializePromoRule);
  }

  const now = new Date();
  const hasActiveRules = rules.some((r) => {
    if (r.status !== "active") return false;
    if (r.effectiveFrom && new Date(r.effectiveFrom) > now) return false;
    if (r.effectiveUntil && new Date(r.effectiveUntil) < now) return false;
    return true;
  });

  return { rules, hasActiveRules };
}

export async function listPromoRulesActiveCheck(app: FastifyInstance, user: JwtUser) {
  const { hasActiveRules } = await listPromoRulesCached(app, user);
  return { hasActiveRules };
}

/** Active rules for the promo engine; uses the same Redis cache as `listPromoRulesCached`. */
export async function getActivePromoRulesForEngineCached(
  app: FastifyInstance,
  outletId: string,
): Promise<PromoRule[]> {
  const key = promoRulesCacheKey(outletId);
  try {
    const raw = await app.redis.get(key);
    if (raw) {
      const parsed = JSON.parse(raw) as ReturnType<typeof serializePromoRule>[];
      return parsed
        .filter((r) => r.status === "active")
        .map((r) => promoRuleFromCacheEntry(outletId, r));
    }
  } catch {
    /* optional redis */
  }
  const fullList = await refreshPromoRulesCache(app, outletId);
  return fullList.filter((r) => r.status === "active");
}

export async function loadActivePromoRulesForOutlet(app: FastifyInstance, outletId: string) {
  return app.prisma.promoRule.findMany({
    where: { outletId, status: "active" },
    orderBy: { createdAt: "asc" },
  });
}

/** Active rules staff can turn on for an order (none are applied until selected). */
export async function listStaffPickablePromoRules(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const rows = await app.prisma.promoRule.findMany({
    where: { outletId, status: "active" },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      discountType: true,
      discountValue: true,
      appliesTo: true,
      applyMode: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    discountType: r.discountType,
    discountValue: Number(r.discountValue),
    appliesTo: r.appliesTo,
    applyMode: r.applyMode,
  }));
}

export async function createPromoRule(app: FastifyInstance, user: JwtUser, body: Record<string, unknown>) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const data = normalizePromoBody(body, false);
  await validatePromoPayload(app.prisma, outletId, data);

  const r = await app.prisma.promoRule.create({
    data: {
      outletId,
      name: data.name,
      ruleType: data.ruleType,
      activeDays: data.activeDays,
      startTime: data.startTime ?? null,
      endTime: data.endTime ?? null,
      appliesTo: data.appliesTo,
      categoryIds: data.categoryIds,
      itemIds: data.itemIds,
      discountType: data.discountType,
      discountValue: new Prisma.Decimal(data.discountValue),
      serviceModeRestriction: data.serviceModeRestriction,
      effectiveFrom: data.effectiveFrom ?? null,
      effectiveUntil: data.effectiveUntil ?? null,
      status: "active",
      applyMode: data.applyMode,
      staffOptInAtOrder: data.staffOptInAtOrder,
    },
  });

  await invalidatePromoRulesCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "promo_rule_created",
    entityId: r.id,
    metadata: { outletId, name: r.name },
  });

  emitPromoRulesUpdated(outletId);
  return serializePromoRule(r);
}

export async function updatePromoRule(app: FastifyInstance, user: JwtUser, ruleId: string, body: Record<string, unknown>) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const existing = await app.prisma.promoRule.findFirst({
    where: { id: ruleId, outletId },
  });
  if (!existing) throw new NotFoundError("Promo rule not found");

  const merged = normalizePromoBody(body, true, existing);
  await validatePromoPayload(app.prisma, outletId, merged);

  const r = await app.prisma.promoRule.update({
    where: { id: ruleId },
    data: {
      name: merged.name,
      ruleType: merged.ruleType,
      activeDays: merged.activeDays,
      startTime: merged.startTime ?? null,
      endTime: merged.endTime ?? null,
      appliesTo: merged.appliesTo,
      categoryIds: merged.categoryIds,
      itemIds: merged.itemIds,
      discountType: merged.discountType,
      discountValue: new Prisma.Decimal(merged.discountValue),
      serviceModeRestriction: merged.serviceModeRestriction,
      effectiveFrom: merged.effectiveFrom ?? null,
      effectiveUntil: merged.effectiveUntil ?? null,
      applyMode: merged.applyMode,
      staffOptInAtOrder: merged.staffOptInAtOrder,
      ...(body.status !== undefined ? { status: body.status as "active" | "inactive" } : {}),
    },
  });

  await invalidatePromoRulesCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "promo_rule_updated",
    entityId: r.id,
    metadata: { outletId, patch: body },
  });

  emitPromoRulesUpdated(outletId);
  return serializePromoRule(r);
}

export async function softDeletePromoRule(app: FastifyInstance, user: JwtUser, ruleId: string) {
  const outletId = requireOutletId(user);
  const staffId = await resolveStaffId(app, user);

  const existing = await app.prisma.promoRule.findFirst({
    where: { id: ruleId, outletId },
  });
  if (!existing) throw new NotFoundError("Promo rule not found");

  const r = await app.prisma.promoRule.update({
    where: { id: ruleId },
    data: { status: "inactive" },
  });

  await invalidatePromoRulesCache(app, outletId);
  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: staffId,
    module: "settings",
    action: "promo_rule_deleted",
    entityId: r.id,
    metadata: { outletId },
  });

  emitPromoRulesUpdated(outletId);
  return serializePromoRule(r);
}

function normalizePromoBody(
  body: Record<string, unknown>,
  partial: boolean,
  existing?: {
    name: string;
    ruleType: PromoRuleType;
    activeDays: number[];
    startTime: string | null;
    endTime: string | null;
    appliesTo: PromoAppliesTo;
    categoryIds: string[];
    itemIds: string[];
    discountType: "percentage" | "flat";
    discountValue: Prisma.Decimal;
    serviceModeRestriction: OrderType[];
    effectiveFrom: Date | null;
    effectiveUntil: Date | null;
    applyMode?: PromoApplyMode;
    staffOptInAtOrder?: boolean;
  },
) {
  const name =
    body.name !== undefined ? String(body.name).trim() : (existing?.name ?? "");
  if (!name) throw new ValidationError("name is required.");

  const ruleType = (body.ruleType ?? existing?.ruleType) as PromoRuleType;
  if (!ruleType) throw new ValidationError("ruleType is required.");

  const activeDays = (body.activeDays ?? existing?.activeDays) as number[] | undefined;
  if (!activeDays) throw new ValidationError("activeDays is required.");

  const startTime =
    body.startTime !== undefined
      ? body.startTime === null
        ? null
        : String(body.startTime)
      : (existing?.startTime ?? null);
  const endTime =
    body.endTime !== undefined
      ? body.endTime === null
        ? null
        : String(body.endTime)
      : (existing?.endTime ?? null);

  const appliesTo = (body.appliesTo ?? existing?.appliesTo) as PromoAppliesTo;
  if (!appliesTo) throw new ValidationError("appliesTo is required.");

  const categoryIds = (body.categoryIds ?? existing?.categoryIds ?? []) as string[];
  const itemIds = (body.itemIds ?? existing?.itemIds ?? []) as string[];

  const discountType = (body.discountType ?? existing?.discountType) as "percentage" | "flat";
  if (!discountType) throw new ValidationError("discountType is required.");

  const discountValueRaw = body.discountValue ?? (existing ? Number(existing.discountValue) : undefined);
  if (discountValueRaw === undefined) throw new ValidationError("discountValue is required.");
  const discountValue = Number(discountValueRaw);

  const serviceModeRestriction = (body.serviceModeRestriction ??
    existing?.serviceModeRestriction ??
    []) as OrderType[];

  let effectiveFrom: Date | null | undefined =
    body.effectiveFrom !== undefined
      ? body.effectiveFrom === null
        ? null
        : new Date(String(body.effectiveFrom))
      : partial
        ? existing?.effectiveFrom
        : null;
  let effectiveUntil: Date | null | undefined =
    body.effectiveUntil !== undefined
      ? body.effectiveUntil === null
        ? null
        : new Date(String(body.effectiveUntil))
      : partial
        ? existing?.effectiveUntil
        : null;

  if (partial && body.effectiveFrom === undefined) effectiveFrom = existing?.effectiveFrom ?? null;
  if (partial && body.effectiveUntil === undefined) effectiveUntil = existing?.effectiveUntil ?? null;

  const staffOptInAtOrder =
    body.staffOptInAtOrder !== undefined
      ? Boolean(body.staffOptInAtOrder)
      : partial
        ? Boolean(existing?.staffOptInAtOrder)
        : false;

  let applyMode: PromoApplyMode;
  if (body.applyMode === "per_line" || body.applyMode === "order_once") {
    applyMode = body.applyMode;
  } else if (partial && existing?.applyMode) {
    applyMode = existing.applyMode;
  } else {
    applyMode = "order_once";
  }

  return {
    name,
    ruleType,
    activeDays,
    startTime,
    endTime,
    appliesTo,
    categoryIds,
    itemIds,
    discountType,
    discountValue,
    serviceModeRestriction,
    effectiveFrom: effectiveFrom ?? null,
    effectiveUntil: effectiveUntil ?? null,
    staffOptInAtOrder,
    applyMode,
  };
}
