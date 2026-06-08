-- CreateTable
CREATE TABLE "StaffTimeClock" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "clockInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clockOutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffTimeClock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StaffTimeClock_outletId_staffId_idx" ON "StaffTimeClock"("outletId", "staffId");

-- CreateIndex
CREATE INDEX "StaffTimeClock_outletId_clockOutAt_idx" ON "StaffTimeClock"("outletId", "clockOutAt");

-- AddForeignKey
ALTER TABLE "StaffTimeClock" ADD CONSTRAINT "StaffTimeClock_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTimeClock" ADD CONSTRAINT "StaffTimeClock_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTimeClock" ADD CONSTRAINT "StaffTimeClock_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
