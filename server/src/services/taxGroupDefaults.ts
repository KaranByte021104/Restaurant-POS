import type { PrismaClient, TaxGroup } from "@prisma/client";

type PrismaLike = Pick<PrismaClient, "taxGroup">;

/**
 * First active tax group for the merchant, preferring one with non-zero CGST+SGST or IGST.
 */
export async function getMerchantDefaultActiveTaxGroup(
  prisma: PrismaLike,
  merchantId: string,
): Promise<TaxGroup | null> {
  const list = await prisma.taxGroup.findMany({
    where: { merchantId, isActive: true },
    orderBy: { createdAt: "asc" },
  });
  if (list.length === 0) return null;
  const withRates = list.find((g) => {
    const cg = Number(g.cgstRate);
    const sg = Number(g.sgstRate);
    const ig = Number(g.igstRate);
    return cg + sg > 0 || ig > 0;
  });
  return withRates ?? list[0]!;
}
