import prismaPkg from "@prisma/client";
import { ensureDefaultRolePermissionsForMerchant } from "../src/services/role-permission-defaults.service";

const { PrismaClient } = prismaPkg as typeof import("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const merchant = await prisma.merchant.upsert({
    where: { email: "owner@example.com" },
    update: {},
    create: {
      legalName: "Demo Merchant Pvt Ltd",
      email: "owner@example.com",
      phone: "9999999999",
      passwordHash: "seed_password_hash",
      onboardingPhase: 3,
    },
  });

  const outlet = await prisma.outlet.upsert({
    where: { code: "DEMO-OUTLET-1" },
    update: {},
    create: {
      merchantId: merchant.id,
      name: "Main Outlet",
      code: "DEMO-OUTLET-1",
      timezone: "Asia/Kolkata",
      currency: "INR",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
    },
  });

  await prisma.taxGroup.upsert({
    where: { id: "seed-tax-standard-gst" },
    update: {},
    create: {
      id: "seed-tax-standard-gst",
      merchantId: merchant.id,
      name: "Standard GST",
      cgstRate: 2.5,
      sgstRate: 2.5,
      igstRate: 5,
      cessRate: 0,
    },
  });

  await prisma.register.upsert({
    where: { id: "3db8be92-ae9a-4af0-85a4-6027a0669dd2" },
    update: { outletId: outlet.id, name: "Counter 1" },
    create: {
      id: "3db8be92-ae9a-4af0-85a4-6027a0669dd2",
      outletId: outlet.id,
      name: "Counter 1",
    },
  });

  await ensureDefaultRolePermissionsForMerchant(prisma, merchant.id);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
