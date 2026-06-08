-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('intra_state', 'inter_state');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "invoiceType" "InvoiceType" NOT NULL DEFAULT 'intra_state';
ALTER TABLE "Order" ADD COLUMN "additionalChargesAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;
