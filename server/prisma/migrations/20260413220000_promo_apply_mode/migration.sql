-- How a promo discount is applied: once on eligible subtotal vs best rule per matching line.
CREATE TYPE "PromoApplyMode" AS ENUM ('per_line', 'order_once');

ALTER TABLE "PromoRule" ADD COLUMN "applyMode" "PromoApplyMode" NOT NULL DEFAULT 'per_line';
