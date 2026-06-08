/** Matches `GET /shifts/:id/report` (Sprint 18 backend). */
export type ShiftReportDataPdf = {
  shiftId: string;
  registerName: string;
  outletName: string;
  staffName: string | null;
  startedAt: string;
  endedAt: string | null;
  duration: string | null;
  openingFloat: number;
  closingFloat: number | null;
  cashVariance: number | null;
  salesSummary: {
    totalOrders: number;
    totalSales: number;
    byServiceMode: { mode: string; orderCount: number; salesTotal: number }[];
    byPaymentMode: { mode: string; amount: number }[];
    totalDiscounts: number;
    totalTax: number;
    totalTips: number;
  };
  orders: Array<{
    invoiceNumber: string | null;
    tableNameOrMode: string;
    totalAmount: number;
    paymentMode: string;
    completedAt: string;
  }>;
  ordersTotalCount: number;
  ordersPage: number;
  ordersPageSize: number;
  staffActivity: Array<{
    staffId: string;
    staffName: string;
    orderCount: number;
    salesTotal: number;
  }>;
  notes: string | null;
};
