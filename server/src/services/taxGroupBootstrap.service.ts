import type { PrismaClient } from "@prisma/client";

/** Common Indian GST slabs; CGST+SGST split 50/50, IGST full (matches billing preview). */
const STANDARD_SLABS = [5, 12, 18, 28] as const;

/**
 * Ensures the merchant has at least one active tax row per standard slab (idempotent).
 * Called when listing tax groups so the product form dropdown is never empty for new merchants.
 */
export async function ensureStandardGstTaxGroupsForMerchant(
  prisma: PrismaClient,
  merchantId: string,
): Promise<void> {
  for (const pct of STANDARD_SLABS) {
    const half = pct / 2;
    const existing = await prisma.taxGroup.findFirst({
      where: {
        merchantId,
        isActive: true,
        cgstRate: half,
        sgstRate: half,
        igstRate: pct,
        cessRate: 0,
      },
    });
    if (existing) continue;

    await prisma.taxGroup.create({
      data: {
        merchantId,
        name: `GST ${pct}%`,
        cgstRate: half,
        sgstRate: half,
        igstRate: pct,
        cessRate: 0,
        isInclusive: false,
        isActive: true,
      },
    });
  }
}
