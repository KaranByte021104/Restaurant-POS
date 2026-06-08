-- Staff-opt-in promos at order time + persisted picks per order
ALTER TABLE "PromoRule" ADD COLUMN "staffOptInAtOrder" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Order" ADD COLUMN "staffPromoPickIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
