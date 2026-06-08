-- Sprint 19: reservations module + customer no-show metric.
CREATE TYPE "ReservationStatus" AS ENUM (
  'pending',
  'confirmed',
  'arrived',
  'seated',
  'completed',
  'no_show',
  'cancelled'
);

ALTER TABLE "Customer"
ADD COLUMN "noShowCount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "Reservation" (
  "id" TEXT NOT NULL,
  "outletId" TEXT NOT NULL,
  "customerId" TEXT,
  "tableId" TEXT,
  "guestName" TEXT NOT NULL,
  "guestPhone" TEXT NOT NULL,
  "guestEmail" TEXT,
  "partySize" INTEGER NOT NULL,
  "reservationDate" DATE NOT NULL,
  "reservationTime" TEXT NOT NULL,
  "slotDurationMinutes" INTEGER NOT NULL,
  "specialRequests" TEXT,
  "status" "ReservationStatus" NOT NULL DEFAULT 'pending',
  "arrivedAt" TIMESTAMP(3),
  "noShowAt" TIMESTAMP(3),
  "cancellationReason" TEXT,
  "createdById" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Reservation_outletId_reservationDate_status_idx"
  ON "Reservation"("outletId", "reservationDate", "status");

CREATE INDEX "Reservation_outletId_tableId_reservationDate_idx"
  ON "Reservation"("outletId", "tableId", "reservationDate");

ALTER TABLE "Reservation"
  ADD CONSTRAINT "Reservation_outletId_fkey"
  FOREIGN KEY ("outletId") REFERENCES "Outlet"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Reservation"
  ADD CONSTRAINT "Reservation_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "Customer"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Reservation"
  ADD CONSTRAINT "Reservation_tableId_fkey"
  FOREIGN KEY ("tableId") REFERENCES "DiningTable"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Reservation"
  ADD CONSTRAINT "Reservation_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "Staff"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
