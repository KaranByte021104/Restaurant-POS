-- Sprint 11: merchant-scoped suppliers, PO totals & line receive tracking, petty cash, PO sequences, per-outlet poNumber uniqueness

-- Supplier: merchant scope + TRD fields
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "merchantId" TEXT;
UPDATE "Supplier" s SET "merchantId" = o."merchantId" FROM "Outlet" o WHERE s."outletId" = o."id" AND s."merchantId" IS NULL;
ALTER TABLE "Supplier" ALTER COLUMN "merchantId" SET NOT NULL;
ALTER TABLE "Supplier" DROP CONSTRAINT IF EXISTS "Supplier_outletId_fkey";
ALTER TABLE "Supplier" DROP COLUMN IF EXISTS "outletId";
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "gstin" TEXT;
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "paymentTerms" TEXT;

-- Purchase order: total amount; poNumber unique per outlet (not globally)
DROP INDEX IF EXISTS "PurchaseOrder_poNumber_key";
CREATE UNIQUE INDEX "PurchaseOrder_outletId_poNumber_key" ON "PurchaseOrder"("outletId", "poNumber");

ALTER TABLE "PurchaseOrder" ADD COLUMN IF NOT EXISTS "totalAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- Line items: ordered vs received
ALTER TABLE "PurchaseOrderLine" RENAME COLUMN "quantity" TO "quantityOrdered";
ALTER TABLE "PurchaseOrderLine" ADD COLUMN IF NOT EXISTS "quantityReceived" DECIMAL(12,3) NOT NULL DEFAULT 0;

-- Petty cash ledger
CREATE TABLE "PettyCash" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "paidBy" TEXT NOT NULL,
    "receiptReference" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PettyCash_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PettyCash_outletId_recordedAt_idx" ON "PettyCash"("outletId", "recordedAt");
CREATE INDEX "PettyCash_outletId_category_idx" ON "PettyCash"("outletId", "category");

ALTER TABLE "PettyCash" ADD CONSTRAINT "PettyCash_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PettyCash" ADD CONSTRAINT "PettyCash_paidBy_fkey" FOREIGN KEY ("paidBy") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Per-outlet PO number sequence (same naming style as invoice_seq_<outlet_uuid>)
DO $$
DECLARE r RECORD;
  seq_name text;
BEGIN
  FOR r IN SELECT id FROM "Outlet" LOOP
    seq_name := 'po_seq_' || replace(r.id::text, '-', '_');
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I AS INTEGER MINVALUE 1 START 1', seq_name);
  END LOOP;
END $$;
