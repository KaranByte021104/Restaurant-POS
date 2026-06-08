-- AlterTable
ALTER TABLE "Merchant" ADD COLUMN IF NOT EXISTS "tradeName" TEXT;
ALTER TABLE "Merchant" ADD COLUMN IF NOT EXISTS "preferredLanguage" TEXT DEFAULT 'en';

-- AlterTable
ALTER TABLE "Register" ADD COLUMN IF NOT EXISTS "deviceIdentifier" TEXT;

-- AlterTable
ALTER TABLE "OutletPreferences" ADD COLUMN IF NOT EXISTS "tipEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "OutletPreferences" ADD COLUMN IF NOT EXISTS "loyaltyEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OutletPreferences" ADD COLUMN IF NOT EXISTS "loyaltyEarnRate" DECIMAL(10,4);
ALTER TABLE "OutletPreferences" ADD COLUMN IF NOT EXISTS "loyaltyRedeemRate" DECIMAL(10,4);
ALTER TABLE "OutletPreferences" ADD COLUMN IF NOT EXISTS "loyaltyMinRedeem" DECIMAL(12,2) NOT NULL DEFAULT 0;
