import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { ValidationError } from "../utils/errors.js";

export type LoyaltyTierConfigRow = {
  id: string;
  merchantId: string;
  tierName: string;
  tierOrder: number;
  minSpend: number;
  maxSpend: number | null;
  colorHex: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LoyaltyTierInput = {
  tierName: string;
  tierOrder: number;
  minSpend: number;
  maxSpend: number | null;
  colorHex?: string | null;
};

const LOYALTY_TIERS_CACHE_TTL_SECONDS = 10 * 60;
const RANGE_TOLERANCE = 0.01;

export function defaultLoyaltyTierSeedRows(merchantId: string) {
  return [
    {
      merchantId,
      tierName: "Bronze",
      tierOrder: 1,
      minSpend: new Prisma.Decimal("0"),
      maxSpend: new Prisma.Decimal("9999.99"),
      colorHex: "#B45309",
      isActive: true,
    },
    {
      merchantId,
      tierName: "Silver",
      tierOrder: 2,
      minSpend: new Prisma.Decimal("10000.00"),
      maxSpend: new Prisma.Decimal("49999.99"),
      colorHex: "#64748B",
      isActive: true,
    },
    {
      merchantId,
      tierName: "Gold",
      tierOrder: 3,
      minSpend: new Prisma.Decimal("50000.00"),
      maxSpend: new Prisma.Decimal("149999.99"),
      colorHex: "#B45309",
      isActive: true,
    },
    {
      merchantId,
      tierName: "Platinum",
      tierOrder: 4,
      minSpend: new Prisma.Decimal("150000.00"),
      maxSpend: null,
      colorHex: "#7C3AED",
      isActive: true,
    },
  ];
}

export function loyaltyTierCacheKey(merchantId: string) {
  return `loyalty:tiers:${merchantId}`;
}

function toDto(row: {
  id: string;
  merchantId: string;
  tierName: string;
  tierOrder: number;
  minSpend: Prisma.Decimal;
  maxSpend: Prisma.Decimal | null;
  colorHex: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): LoyaltyTierConfigRow {
  return {
    id: row.id,
    merchantId: row.merchantId,
    tierName: row.tierName,
    tierOrder: row.tierOrder,
    minSpend: Number(row.minSpend),
    maxSpend: row.maxSpend == null ? null : Number(row.maxSpend),
    colorHex: row.colorHex,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDecimalString(n: number) {
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

function hasLoyaltyTierDelegate(client: unknown): client is {
  loyaltyTierConfig: {
    findMany: Function;
    createMany: Function;
    deleteMany: Function;
  };
} {
  const c = client as { loyaltyTierConfig?: { findMany?: Function; createMany?: Function; deleteMany?: Function } };
  return Boolean(c.loyaltyTierConfig?.findMany && c.loyaltyTierConfig?.createMany && c.loyaltyTierConfig?.deleteMany);
}

function isMissingRelationError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("42P01") || msg.includes("relation \"LoyaltyTierConfig\" does not exist");
}

async function ensureLoyaltyTierTableExists(app: FastifyInstance) {
  await app.prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "LoyaltyTierConfig" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "merchantId" TEXT NOT NULL,
      "tierName" VARCHAR(50) NOT NULL,
      "tierOrder" INTEGER NOT NULL,
      "minSpend" DECIMAL(12,2) NOT NULL,
      "maxSpend" DECIMAL(12,2),
      "colorHex" VARCHAR(7),
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await app.prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyTierConfig_merchantId_tierOrder_key" ON "LoyaltyTierConfig"("merchantId","tierOrder");`,
  );
  await app.prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyTierConfig_merchantId_tierName_key" ON "LoyaltyTierConfig"("merchantId","tierName");`,
  );
  await app.prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "LoyaltyTierConfig_merchantId_isActive_tierOrder_idx" ON "LoyaltyTierConfig"("merchantId","isActive","tierOrder");`,
  );
}

type RawTierRow = {
  id: string;
  merchantId: string;
  tierName: string;
  tierOrder: number;
  minSpend: string | number;
  maxSpend: string | number | null;
  colorHex: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
};

function rawToDto(row: RawTierRow): LoyaltyTierConfigRow {
  return {
    id: row.id,
    merchantId: row.merchantId,
    tierName: row.tierName,
    tierOrder: Number(row.tierOrder),
    minSpend: Number(row.minSpend ?? 0),
    maxSpend: row.maxSpend == null ? null : Number(row.maxSpend),
    colorHex: row.colorHex,
    isActive: Boolean(row.isActive),
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export function validateLoyaltyTierInputs(input: LoyaltyTierInput[]) {
  if (input.length < 2 || input.length > 6) {
    throw new ValidationError("Tier configuration must contain between 2 and 6 tiers.");
  }
  const sorted = [...input].sort((a, b) => a.tierOrder - b.tierOrder);
  const names = new Set<string>();

  for (let i = 0; i < sorted.length; i += 1) {
    const row = sorted[i]!;
    const expectedOrder = i + 1;
    if (row.tierOrder !== expectedOrder) {
      throw new ValidationError("tierOrder values must be sequential starting at 1 with no gaps.");
    }
    const name = row.tierName.trim();
    if (!name) throw new ValidationError("tierName is required.");
    if (names.has(name.toLowerCase())) {
      throw new ValidationError("tierName values must be unique.");
    }
    names.add(name.toLowerCase());
    if (!Number.isFinite(row.minSpend) || row.minSpend < 0) {
      throw new ValidationError("minSpend must be a non-negative number.");
    }
    if (row.maxSpend != null && (!Number.isFinite(row.maxSpend) || row.maxSpend < 0)) {
      throw new ValidationError("maxSpend must be null or a non-negative number.");
    }
    if (row.colorHex != null && row.colorHex.trim() !== "" && !/^#[0-9a-fA-F]{6}$/.test(row.colorHex.trim())) {
      throw new ValidationError("colorHex must be a valid #RRGGBB value.");
    }
  }

  if (Math.abs(sorted[0]!.minSpend - 0) > RANGE_TOLERANCE) {
    throw new ValidationError("The first tier minSpend must be 0.");
  }

  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i]!.minSpend <= sorted[i - 1]!.minSpend) {
      throw new ValidationError("Each tier minSpend must be greater than the previous tier.");
    }
  }

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const row = sorted[i]!;
    const next = sorted[i + 1]!;
    if (row.maxSpend == null) {
      throw new ValidationError("Only the highest tier can have maxSpend as null.");
    }
    const expected = Number((next.minSpend - 0.01).toFixed(2));
    if (Math.abs(row.maxSpend - expected) > RANGE_TOLERANCE) {
      throw new ValidationError("Each maxSpend must equal next tier minSpend minus 0.01.");
    }
  }

  if (sorted[sorted.length - 1]!.maxSpend !== null) {
    throw new ValidationError("The highest tier must have maxSpend = null.");
  }
}

export async function getMerchantLoyaltyTierConfig(app: FastifyInstance, merchantId: string) {
  const cacheKey = loyaltyTierCacheKey(merchantId);
  const cached = await app.redis.get(cacheKey);
  if (cached) return JSON.parse(cached) as LoyaltyTierConfigRow[];

  let out: LoyaltyTierConfigRow[];
  if (hasLoyaltyTierDelegate(app.prisma)) {
    try {
      const rows = await app.prisma.loyaltyTierConfig.findMany({
        where: { merchantId, isActive: true },
        orderBy: { tierOrder: "asc" },
      });
      out = rows.map(toDto);
    } catch (error) {
      if (!isMissingRelationError(error)) throw error;
      await ensureLoyaltyTierTableExists(app);
      const rows = await app.prisma.loyaltyTierConfig.findMany({
        where: { merchantId, isActive: true },
        orderBy: { tierOrder: "asc" },
      });
      out = rows.map(toDto);
    }
  } else {
    let rows: RawTierRow[] = [];
    try {
      rows = await app.prisma.$queryRaw<RawTierRow[]>`
        SELECT
          "id",
          "merchantId",
          "tierName",
          "tierOrder",
          "minSpend",
          "maxSpend",
          "colorHex",
          "isActive",
          "createdAt",
          "updatedAt"
        FROM "LoyaltyTierConfig"
        WHERE "merchantId" = ${merchantId}
          AND "isActive" = true
        ORDER BY "tierOrder" ASC
      `;
    } catch (error) {
      if (!isMissingRelationError(error)) throw error;
      await ensureLoyaltyTierTableExists(app);
      rows = await app.prisma.$queryRaw<RawTierRow[]>`
        SELECT
          "id",
          "merchantId",
          "tierName",
          "tierOrder",
          "minSpend",
          "maxSpend",
          "colorHex",
          "isActive",
          "createdAt",
          "updatedAt"
        FROM "LoyaltyTierConfig"
        WHERE "merchantId" = ${merchantId}
          AND "isActive" = true
        ORDER BY "tierOrder" ASC
      `;
    }
    out = rows.map(rawToDto);
  }
  if (out.length === 0) {
    await seedDefaultLoyaltyTierConfigRows(app, merchantId);
    return getMerchantLoyaltyTierConfig(app, merchantId);
  }
  await app.redis.set(cacheKey, JSON.stringify(out), "EX", LOYALTY_TIERS_CACHE_TTL_SECONDS);
  return out;
}

export async function invalidateMerchantLoyaltyTierCache(app: FastifyInstance, merchantId: string) {
  await app.redis.del(loyaltyTierCacheKey(merchantId));
}

export async function replaceMerchantLoyaltyTierConfigRows(
  app: FastifyInstance,
  merchantId: string,
  tiers: LoyaltyTierInput[],
) {
  const normalized = [...tiers]
    .sort((a, b) => a.tierOrder - b.tierOrder)
    .map((row) => ({
      merchantId,
      tierName: row.tierName.trim(),
      tierOrder: row.tierOrder,
      minSpend: row.minSpend,
      maxSpend: row.maxSpend,
      colorHex: row.colorHex?.trim() || null,
      isActive: true,
    }));

  if (hasLoyaltyTierDelegate(app.prisma)) {
    await app.prisma.$transaction(async (tx) => {
      await tx.loyaltyTierConfig.deleteMany({ where: { merchantId } });
      await tx.loyaltyTierConfig.createMany({
        data: normalized.map((row) => ({
          merchantId: row.merchantId,
          tierName: row.tierName,
          tierOrder: row.tierOrder,
          minSpend: new Prisma.Decimal(toDecimalString(row.minSpend)),
          maxSpend: row.maxSpend == null ? null : new Prisma.Decimal(toDecimalString(row.maxSpend)),
          colorHex: row.colorHex,
          isActive: true,
        })),
      });
    });
    return;
  }

  await app.prisma.$transaction(async (tx) => {
    try {
      await tx.$executeRaw`SELECT 1 FROM "LoyaltyTierConfig" LIMIT 1`;
    } catch (error) {
      if (!isMissingRelationError(error)) throw error;
      await ensureLoyaltyTierTableExists(app);
    }
    await tx.$executeRaw`
      DELETE FROM "LoyaltyTierConfig"
      WHERE "merchantId" = ${merchantId}
    `;
    for (const row of normalized) {
      await tx.$executeRaw`
        INSERT INTO "LoyaltyTierConfig"
          ("id","merchantId","tierName","tierOrder","minSpend","maxSpend","colorHex","isActive","createdAt","updatedAt")
        VALUES
          (${randomUUID()}, ${row.merchantId}, ${row.tierName}, ${row.tierOrder},
           ${new Prisma.Decimal(toDecimalString(row.minSpend))},
           ${row.maxSpend == null ? null : new Prisma.Decimal(toDecimalString(row.maxSpend))},
           ${row.colorHex}, true, NOW(), NOW())
      `;
    }
  });
}

export async function seedDefaultLoyaltyTierConfigRows(app: FastifyInstance, merchantId: string) {
  const defaults = defaultLoyaltyTierSeedRows(merchantId);
  if (hasLoyaltyTierDelegate(app.prisma)) {
    await app.prisma.loyaltyTierConfig.createMany({ data: defaults });
    return;
  }
  await ensureLoyaltyTierTableExists(app);
  for (const row of defaults) {
    await app.prisma.$executeRaw`
      INSERT INTO "LoyaltyTierConfig"
        ("id","merchantId","tierName","tierOrder","minSpend","maxSpend","colorHex","isActive","createdAt","updatedAt")
      VALUES
        (${randomUUID()}, ${row.merchantId}, ${row.tierName}, ${row.tierOrder},
         ${row.minSpend}, ${row.maxSpend}, ${row.colorHex}, true, NOW(), NOW())
      ON CONFLICT ("merchantId","tierOrder") DO NOTHING
    `;
  }
}
