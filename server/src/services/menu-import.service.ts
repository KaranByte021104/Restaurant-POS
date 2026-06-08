import type { FastifyInstance } from "fastify";
import { invalidateMenuCaches } from "./menu-cache.service";
import { emitMenuUpdated } from "./menu-socket.service";

export function bulkImportJobKey(jobId: string) {
  return `menu:bulk-import:${jobId}`;
}

export type BulkImportJobStatus = {
  status: "queued" | "running" | "completed" | "failed";
  total: number;
  processed: number;
  failed: number;
  errors: Array<{ row: number; message: string }>;
  startedAt?: string;
  finishedAt?: string;
};

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inq = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') {
      inq = !inq;
    } else if (c === "," && !inq) {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map((s) => s.replace(/^"|"$/g, "").trim());
}

/** Expected columns: name, category_name, base_price, tax_group_name, food_type, description */
export function parseMenuImportCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]!).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]!);
    const row: Record<string, string> = {};
    header.forEach((h, idx) => {
      row[h] = (cells[idx] ?? "").trim();
    });
    rows.push(row);
  }
  return rows;
}

async function mergeJobStatus(
  app: FastifyInstance,
  jobId: string,
  patch: Partial<BulkImportJobStatus>,
): Promise<BulkImportJobStatus> {
  const key = bulkImportJobKey(jobId);
  let prev: BulkImportJobStatus = {
    status: "queued",
    total: 0,
    processed: 0,
    failed: 0,
    errors: [],
  };
  try {
    const raw = await app.redis.get(key);
    if (raw) prev = { ...prev, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  const next = { ...prev, ...patch, errors: patch.errors ?? prev.errors };
  await app.redis.set(key, JSON.stringify(next), "EX", 86_400);
  return next;
}

export async function getBulkImportJobStatus(app: FastifyInstance, jobId: string): Promise<BulkImportJobStatus | null> {
  const raw = await app.redis.get(bulkImportJobKey(jobId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BulkImportJobStatus;
  } catch {
    return null;
  }
}

export type BulkImportRow = Record<string, string>;

export function scheduleBulkImportJob(
  app: FastifyInstance,
  params: {
    jobId: string;
    outletId: string;
    merchantId: string;
    actorId: string | null;
    rows: BulkImportRow[];
  },
) {
  void mergeJobStatus(app, params.jobId, {
    status: "queued",
    total: params.rows.length,
    processed: 0,
    failed: 0,
    errors: [],
    startedAt: new Date().toISOString(),
  });

  setImmediate(() => {
    void runBulkImportJob(app, params).catch((err: unknown) => {
      app.log.error({ err }, "bulk import job failed");
      void mergeJobStatus(app, params.jobId, {
        status: "failed",
        finishedAt: new Date().toISOString(),
        errors: [{ row: 0, message: err instanceof Error ? err.message : "Unknown error" }],
      });
    });
  });
}

async function runBulkImportJob(
  app: FastifyInstance,
  params: {
    jobId: string;
    outletId: string;
    merchantId: string;
    actorId: string | null;
    rows: BulkImportRow[];
  },
) {
  const { jobId, outletId, merchantId, rows } = params;
  const errors: Array<{ row: number; message: string }> = [];
  let failed = 0;
  let processed = 0;

  await mergeJobStatus(app, jobId, { status: "running", total: rows.length });

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const rowNum = i + 2;
    try {
      const name = row.name?.trim() || row["item_name"]?.trim();
      const categoryName = row.category_name?.trim();
      const priceRaw = row.base_price?.trim();
      const taxName = row.tax_group_name?.trim();
      if (!name) throw new Error("Missing name");
      if (!categoryName) throw new Error("Missing category_name");
      if (!priceRaw) throw new Error("Missing base_price");
      if (!taxName) throw new Error("Missing tax_group_name");

      const basePrice = Number(priceRaw);
      if (Number.isNaN(basePrice) || basePrice < 0) throw new Error("Invalid base_price");

      let category = await app.prisma.menuCategory.findFirst({
        where: { outletId, name: categoryName, parentId: null, isActive: true },
      });
      if (!category) {
        category = await app.prisma.menuCategory.create({
          data: { outletId, name: categoryName, sortOrder: 0 },
        });
      }

      const taxGroup = await app.prisma.taxGroup.findFirst({
        where: { merchantId, name: taxName, isActive: true },
      });
      if (!taxGroup) throw new Error(`Tax group "${taxName}" not found`);

      const ft = (row.food_type ?? row.foodtype ?? "").trim().toLowerCase();
      const isVeg = ft === "veg" || ft === "vegetarian" || ft === "v";

      await app.prisma.menuItem.create({
        data: {
          outletId,
          categoryId: category.id,
          name,
          description: row.description?.trim() || null,
          basePrice,
          taxGroupId: taxGroup.id,
          isVeg,
          isAvailable: true,
        },
      });
    } catch (e) {
      failed += 1;
      errors.push({
        row: rowNum,
        message: e instanceof Error ? e.message : String(e),
      });
    }
    processed += 1;
    if (processed % 10 === 0 || processed === rows.length) {
      await mergeJobStatus(app, jobId, { processed, failed, errors: [...errors] });
    }
  }

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await mergeJobStatus(app, jobId, {
    status: "completed",
    processed,
    failed,
    errors,
    finishedAt: new Date().toISOString(),
  });
}
