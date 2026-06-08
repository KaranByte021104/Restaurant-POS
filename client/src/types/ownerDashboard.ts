/** `GET /api/v1/owner/dashboard/*` (Sprint 16). */

export type OwnerOverviewOutletRow = {
  outletId: string;
  outletName: string;
  city: string | null;
  salesToday: number;
  billsToday: number;
  isOpen: boolean;
};

export type OwnerDashboardOverview = {
  today: {
    totalSalesToday: number;
    totalBillsToday: number;
    newCustomersToday: number;
    totalTipsToday: number;
    byOutlet: OwnerOverviewOutletRow[];
  };
  paymentSummary: Record<string, number> & { totalCollected: number };
  todayBookings: number;
  activeAlerts: number;
};

export type OwnerDashboardSummaryPeriod = "today" | "yesterday" | "this_month" | "last_month";

export type OwnerDashboardSummary = {
  period: OwnerDashboardSummaryPeriod;
  primaryTimezone: string;
  sales: { current: number; previous: number; changePercent: number };
  expense: { current: number; previous: number; changePercent: number };
  purchase: { current: number; previous: number; changePercent: number };
  paymentBreakdown: {
    current: Record<string, number>;
    previous: Record<string, number>;
  };
  topSellingItem: {
    name: string | null;
    quantity: number;
    comparisonToPreviousPeriod: {
      current: number;
      previous: number;
      changePercent: number;
      previousTopName: string | null;
    };
  };
  comparisonToPreviousPeriod: {
    sales: { current: number; previous: number; changePercent: number };
    expense: { current: number; previous: number; changePercent: number };
    purchase: { current: number; previous: number; changePercent: number };
  };
};

export type OwnerDashboardChart = {
  primaryTimezone: string;
  byDay: Array<{ date: string; totalSales: number; byOutlet: { outletId: string; outletName: string; sales: number }[] }>;
  byHour: Array<{ hour: number; totalSales: number }>;
};

export type OwnerTopProductRow = {
  menuItemId: string;
  itemName: string;
  categoryName: string;
  quantitySoldToday: number;
  revenueToday: number;
};

export type OwnerTopProductsResponse = {
  topProducts: OwnerTopProductRow[];
  bottomProducts: OwnerTopProductRow[];
};

export type OwnerActivityItem = {
  timestamp: string;
  outletName: string | null;
  actorName: string | null;
  description: string;
  eventType: string;
  raw: Record<string, unknown>;
};

export type OwnerActivityResponse = {
  activity: OwnerActivityItem[];
};

export type OwnerOutletStatusRow = {
  outletId: string;
  outletName: string;
  city: string | null;
  isShiftOpen: boolean;
  openShiftCount: number;
  activeOrderCount: number;
  salesToday: number;
  activeAlertCount: number;
  lastActivityAt: string | null;
};
