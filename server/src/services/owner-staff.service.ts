import type { PrismaClient } from "@prisma/client";

/**
 * Merchant owners authenticate as `Merchant`, not `Staff`, but shifts and other flows need a staff row.
 * Ensures one active `owner`-role staff per outlet for audit and shift linkage.
 */
export async function ensureOwnerStaffForOutlet(
  prisma: PrismaClient,
  merchantId: string,
  outletId: string,
): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.staff.findFirst({
      where: { merchantId, outletId, role: "owner", isActive: true },
      select: { id: true },
    });
    if (existing) return existing;

    const merchant = await tx.merchant.findUniqueOrThrow({
      where: { id: merchantId },
      select: { legalName: true },
    });

    const created = await tx.staff.create({
      data: {
        merchantId,
        outletId,
        fullName: merchant.legalName?.trim() || "Owner",
        role: "owner",
      },
      select: { id: true },
    });
    return created;
  });
}
