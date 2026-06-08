-- AlterTable
ALTER TABLE "TaxGroup" ADD COLUMN "totalRate" DECIMAL(5,2) NOT NULL DEFAULT 0;

UPDATE "TaxGroup" SET "totalRate" = "cgstRate" + "sgstRate";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "customFieldValues" JSONB;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN "promoDiscountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CreateEnum
CREATE TYPE "PromoRuleType" AS ENUM ('time_based', 'combined', 'day_based');

-- CreateEnum
CREATE TYPE "PromoAppliesTo" AS ENUM ('all_items', 'category', 'specific_items');

-- CreateEnum
CREATE TYPE "PromoRuleStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "OutletCustomFieldType" AS ENUM ('text', 'number', 'boolean', 'select');

-- CreateTable
CREATE TABLE "PromoRule" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ruleType" "PromoRuleType" NOT NULL,
    "activeDays" INTEGER[] NOT NULL DEFAULT '{}',
    "startTime" TEXT,
    "endTime" TEXT,
    "appliesTo" "PromoAppliesTo" NOT NULL,
    "categoryIds" TEXT[] NOT NULL DEFAULT '{}',
    "itemIds" TEXT[] NOT NULL DEFAULT '{}',
    "discountType" "DiscountValueType" NOT NULL,
    "discountValue" DECIMAL(12,4) NOT NULL,
    "serviceModeRestriction" "OrderType"[] NOT NULL DEFAULT '{}',
    "effectiveFrom" TIMESTAMP(3),
    "effectiveUntil" TIMESTAMP(3),
    "status" "PromoRuleStatus" NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromoRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutletCustomField" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "fieldName" TEXT NOT NULL,
    "fieldType" "OutletCustomFieldType" NOT NULL,
    "options" JSONB,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "appliesToDineIn" BOOLEAN NOT NULL DEFAULT true,
    "appliesToTakeaway" BOOLEAN NOT NULL DEFAULT true,
    "appliesToDelivery" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutletCustomField_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "OrderDiscount" ADD COLUMN "promoRuleId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "OutletCustomField_outletId_fieldName_key" ON "OutletCustomField"("outletId", "fieldName");

-- AddForeignKey
ALTER TABLE "PromoRule" ADD CONSTRAINT "PromoRule_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutletCustomField" ADD CONSTRAINT "OutletCustomField_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderDiscount" ADD CONSTRAINT "OrderDiscount_promoRuleId_fkey" FOREIGN KEY ("promoRuleId") REFERENCES "PromoRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
