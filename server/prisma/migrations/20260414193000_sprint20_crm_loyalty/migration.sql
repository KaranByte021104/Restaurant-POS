-- Sprint 20 CRM + loyalty foundation

CREATE TYPE "LoyaltyTransactionType" AS ENUM ('earned', 'redeemed', 'adjusted', 'expired');

ALTER TABLE "Customer"
  ADD COLUMN "address" TEXT,
  ADD COLUMN "loyaltyTier" TEXT NOT NULL DEFAULT 'Bronze',
  ADD COLUMN "loyaltyPoints" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "totalSpend" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "totalOrders" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastSeenAt" TIMESTAMP(3);

ALTER TABLE "Customer"
  ADD CONSTRAINT "Customer_loyaltyPoints_non_negative" CHECK ("loyaltyPoints" >= 0);

CREATE UNIQUE INDEX "Customer_merchantId_phone_key" ON "Customer"("merchantId", "phone");
CREATE INDEX "Customer_merchantId_fullName_idx" ON "Customer"("merchantId", "fullName");
CREATE INDEX "Customer_merchantId_createdAt_idx" ON "Customer"("merchantId", "createdAt");
CREATE INDEX "Customer_merchantId_lastSeenAt_idx" ON "Customer"("merchantId", "lastSeenAt");

CREATE TABLE "LoyaltyTransaction" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "orderId" TEXT,
  "transactionType" "LoyaltyTransactionType" NOT NULL,
  "points" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "metadata" JSONB,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LoyaltyTransaction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LoyaltyTransaction_customerId_createdAt_idx" ON "LoyaltyTransaction"("customerId", "createdAt");
CREATE INDEX "LoyaltyTransaction_orderId_transactionType_idx" ON "LoyaltyTransaction"("orderId", "transactionType");

ALTER TABLE "LoyaltyTransaction"
  ADD CONSTRAINT "LoyaltyTransaction_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LoyaltyTransaction"
  ADD CONSTRAINT "LoyaltyTransaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
