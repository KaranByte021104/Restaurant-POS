/**
 * One-off: upload existing merchant logos from local `/uploads/shop-logos/` to R2 and update `merchant.logoUrl`.
 * Run when `R2_*` env vars are set: `pnpm --filter @pos/server exec tsx scripts/migrate-logos-to-r2.ts`
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { config } from "../src/config";
import { uploadFile } from "../src/services/storageService";

const prisma = new PrismaClient();

async function main() {
  if (!config.r2) {
    console.error("R2 is not configured (set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL).");
    process.exit(1);
  }

  const merchants = await prisma.merchant.findMany({
    where: { logoUrl: { startsWith: "/uploads/" }, isActive: true },
    select: { id: true, logoUrl: true },
  });

  for (const m of merchants) {
    const rel = (m.logoUrl ?? "").replace(/^\/+/, "");
    const abs = join(config.uploadsDir, rel.replace(/^uploads\/?/, ""));
    try {
      const buf = await readFile(abs);
      const ext = (rel.split(".").pop() ?? "jpg").toLowerCase();
      const key = `logos/${m.id}/migrated-${Date.now()}.${ext}`;
      const ct =
        ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/jpeg";
      const publicUrl = await uploadFile(buf, key, ct);
      await prisma.merchant.update({ where: { id: m.id }, data: { logoUrl: publicUrl } });
      console.log("Migrated", m.id, "->", publicUrl);
    } catch (e) {
      console.warn("Skip", m.id, rel, e);
    }
  }

  await prisma.$disconnect();
}

void main();
