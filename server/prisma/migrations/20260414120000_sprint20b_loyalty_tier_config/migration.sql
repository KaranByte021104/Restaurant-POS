-- CreateTable
CREATE TABLE "LoyaltyTierConfig" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "tierName" VARCHAR(50) NOT NULL,
    "tierOrder" INTEGER NOT NULL,
    "minSpend" DECIMAL(12,2) NOT NULL,
    "maxSpend" DECIMAL(12,2),
    "colorHex" VARCHAR(7),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyTierConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyTierConfig_merchantId_tierOrder_key" ON "LoyaltyTierConfig"("merchantId", "tierOrder");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyTierConfig_merchantId_tierName_key" ON "LoyaltyTierConfig"("merchantId", "tierName");

-- CreateIndex
CREATE INDEX "LoyaltyTierConfig_merchantId_isActive_tierOrder_idx" ON "LoyaltyTierConfig"("merchantId", "isActive", "tierOrder");

-- AddForeignKey
ALTER TABLE "LoyaltyTierConfig" ADD CONSTRAINT "LoyaltyTierConfig_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
