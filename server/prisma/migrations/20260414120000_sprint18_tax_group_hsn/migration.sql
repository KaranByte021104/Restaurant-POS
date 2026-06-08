-- Sprint 18: optional HSN on tax groups for invoice line items.
ALTER TABLE "TaxGroup" ADD COLUMN "hsnCode" VARCHAR(8);
