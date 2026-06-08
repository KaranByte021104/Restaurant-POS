export type ReservationStatus =
  | "pending"
  | "confirmed"
  | "arrived"
  | "seated"
  | "completed"
  | "no_show"
  | "cancelled";

export type ReservationRow = {
  id: string;
  outletId: string;
  customerId: string | null;
  tableId: string | null;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  partySize: number;
  reservationDate: string;
  reservationTime: string;
  slotDurationMinutes: number;
  specialRequests: string | null;
  status: ReservationStatus;
  arrivedAt: string | null;
  noShowAt: string | null;
  cancellationReason: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  tableName: string | null;
  tableLayout: {
    tableId: string;
    tableName: string;
    status: string;
    capacity: number;
    shape: string;
    posX: number;
    posY: number;
  } | null;
  customerName: string | null;
  customerMobile: string | null;
  timeUntilReservation: number;
};

export type ReservationCalendarDay = {
  date: string;
  reservationCount: number;
  confirmedCount: number;
  pendingCount: number;
};

export type ReservationAvailability = {
  available: boolean;
  reason?: string;
  slots: Array<{
    time: string;
    availableTables: Array<{ tableId: string; tableName: string; capacity: number }>;
  }>;
};
