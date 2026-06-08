/** API shapes for `GET /api/v1/reports/*` (Sprint 12). */

export type DailySalesDayRow = {
  date: string;
  totalOrders: number;
  totalSales: number;
  totalDiscount: number;
  totalTax: number;
  totalAdditionalCharges: number;
  averageOrderValue: number;
  byServiceMode: { dine_in: number; takeaway: number; delivery: number };
};

export type DailySalesResponse = {
  daily: DailySalesDayRow[];
  summary: {
    totalOrders: number;
    totalSales: number;
    totalDiscount: number;
    totalTax: number;
    totalAdditionalCharges: number;
    averageOrderValue: number;
    peakDay: string | null;
    peakHour: number | null;
    newCustomers?: number;
  };
  meta?: { csvNote?: string | null };
};

export type PaymentReceivedItem = {
  paymentId: string;
  orderId: string;
  invoiceNumber: string | null;
  paymentMode: string;
  amount: number;
  gatewayReference: string | null;
  recordedBy: string | null;
  recordedAt: string;
  isTip: boolean;
  isRefunded: boolean;
};

export type PaymentReceivedSummary = {
  byMode: Record<string, number>;
  totalTips: number;
  totalRefunds: number;
  netAmount: number;
};

export type PaymentReceivedListResponse = {
  page: number;
  pageSize: number;
  total: number;
  summary: PaymentReceivedSummary;
  items: PaymentReceivedItem[];
};

export type DailyPaymentsDay = {
  date: string;
  cash: number;
  card: number;
  upi: number;
  wallet: number;
  bnpl: number;
  voucher: number;
  custom: number;
  total: number;
};

export type DailyPaymentsResponse = {
  daily: DailyPaymentsDay[];
  weeklyBreakdown: Array<DailyPaymentsDay & { period: string }>;
  monthlyBreakdown: Array<DailyPaymentsDay & { period: string }>;
};

export type ProductWiseItem = {
  menuItemId: string;
  itemName: string;
  categoryName: string;
  quantitySold: number;
  grossRevenue: number;
  discountGiven: number;
  netRevenue: number;
  averageSellingPrice: number;
};

export type ProductWiseCategory = {
  categoryName: string;
  quantitySold: number;
  grossRevenue: number;
  discountGiven: number;
  netRevenue: number;
  averageSellingPrice: number;
};

export type ProductWiseResponse = {
  byItem: ProductWiseItem[];
  byCategory: ProductWiseCategory[];
  topItems: { menuItemId: string; itemName: string; quantitySold: number }[];
  slowItems: { menuItemId: string; itemName: string; categoryName: string }[];
  meta?: { csvNote?: string | null };
};

export type TaxByRate = {
  rate: number;
  slabLabel: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalTax: number;
};

export type TaxDayRow = {
  date: string;
  summary: { totalCgst: number; totalSgst: number; totalIgst: number; totalTax: number };
  byRate: TaxByRate[];
};

export type TaxesResponse = {
  summary: { totalCgst: number; totalSgst: number; totalIgst: number; totalTax: number };
  byRate: TaxByRate[];
  byDay: TaxDayRow[];
};

export type InvoiceReportItem = {
  invoiceNumber: string | null;
  orderId: string;
  createdAt: string;
  serviceMode: string;
  tableName: string | null;
  customerName: string | null;
  customerMobile: string | null;
  staffName: string | null;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  additionalCharges: number;
  tipAmount: number;
  totalAmount: number;
  paymentModes: string;
  status: string;
};

export type InvoicesListResponse = {
  page: number;
  pageSize: number;
  total: number;
  items: InvoiceReportItem[];
};

export type ShiftReportItem = {
  shiftId: string;
  registerName: string;
  staffName: string;
  startedAt: string;
  endedAt: string | null;
  duration: number;
  openingFloat: number;
  closingFloat: number | null;
  cashVariance: number | null;
  totalOrders: number;
  totalSales: number;
  totalCash: number;
  totalCard: number;
  totalUPI: number;
  totalOtherModes: number;
  totalDiscount: number;
  totalTax: number;
  totalTips: number;
};

export type ShiftListResponse = {
  page: number;
  pageSize: number;
  total: number;
  items: ShiftReportItem[];
};

/** Sprint 13 */
export type ExpensesByCategory = {
  category: string;
  totalAmount: number;
  transactionCount: number;
  percentageOfTotal: number;
};

export type ExpensesByDay = { date: string; totalExpenses: number };

export type ExpensesTransaction = {
  id: string;
  amount: number;
  category: string;
  description: string;
  paidBy: string;
  paidByName: string;
  receiptReference: string | null;
  recordedAt: string;
};

export type ExpensesReportResponse = {
  byCategory: ExpensesByCategory[];
  byDay: ExpensesByDay[];
  summary: {
    totalExpenses: number;
    averagePerDay: number;
    highestDay: { date: string; amount: number } | null;
    mostUsedCategory: string | null;
  };
  transactions: { total: number; items: ExpensesTransaction[] };
};

export type StaffTipsByStaff = {
  staffId: string;
  staffName: string;
  role: string;
  totalTips: number;
  tipCount: number;
  averageTipPerOrder: number;
};

export type StaffTipsReportResponse = {
  pooledTotal: number;
  byStaff: StaffTipsByStaff[];
  byDay: { date: string; pooled: number; attributed: number }[];
  summary: {
    grandTotalTips: number;
    pooledTips: number;
    attributedTips: number;
    staffWithMostTips: { name: string; amount: number } | null;
  };
};

export type StaffCommissionRow = {
  staffId: string;
  staffName: string;
  role: string;
  commissionType: string;
  commissionValue: number;
  totalOrders: number;
  totalSales: number;
  commissionEarned: number;
};

export type StaffCommissionReportResponse = {
  byStaff: StaffCommissionRow[];
  summary: {
    totalCommissionPayout: number;
    highestEarner: { name: string; amount: number } | null;
  };
};

export type WasteByItem = {
  inventoryItemId: string;
  itemName: string;
  unit: string;
  totalWasted: number;
  wastedValue: number;
  wastageCount: number;
};

export type WasteMovementRow = {
  id: string;
  createdAt: string;
  itemId: string;
  itemName: string;
  unit: string;
  qtyAbs: number;
  value: number;
  reasonNorm: string;
  reasonDisplay: string;
  staffName: string | null;
};

export type WasteReportResponse = {
  byItem: WasteByItem[];
  byReason: { reason: string; count: number }[];
  byDay: { date: string; totalQuantity: number; totalValue: number }[];
  movements: WasteMovementRow[];
  summary: {
    totalWastedValue: number;
    totalWastedItems: number;
    worstDay: { date: string; value: number } | null;
  };
};

export type RecipeCostingPeriodItem = {
  menuItemId: string;
  name: string;
  category: string | null;
  sellingPrice: number;
  ingredientCostPerUnit: number;
  unitsSoldInPeriod: number;
  totalRevenue: number;
  totalCostInPeriod: number;
  grossProfit: number;
  marginPercent: number | null;
};

export type RecipeCostingPeriodResponse = {
  items: RecipeCostingPeriodItem[];
  summary: {
    totalRevenue: number;
    totalIngredientCost: number;
    grossProfit: number;
    overallMarginPercent: number | null;
  };
};

export type CustomersByActivity = {
  customerId: string;
  customerName: string;
  customerMobile: string;
  orderCount: number;
  totalSpend: number;
  averageOrderValue: number;
  lastOrderDate: string;
  loyaltyTier: string;
  isNewInPeriod: boolean;
};

export type CustomersReportResponse = {
  byActivity: CustomersByActivity[];
  summary: {
    newCustomers: number;
    returningCustomers: number;
    totalCustomers: number;
    averageOrdersPerCustomer: number;
    topSpender: { name: string; totalSpend: number } | null;
    totalLoyaltyPointsOutstanding?: number;
    totalPointsEarnedInPeriod?: number;
    totalPointsRedeemedInPeriod?: number;
    tierDistribution?: Record<string, number>;
  };
  retention: {
    customersFromPreviousPeriod: number;
    retentionRate: number | null;
  };
};

export type MultiOutletRow = {
  outletId: string;
  outletName: string;
  city: string;
  totalOrders: number;
  totalSales: number;
  totalDiscount: number;
  totalTax: number;
  averageOrderValue: number;
  topSellingItem: { name: string; quantity: number } | null;
  paymentModeBreakdown: Record<string, number>;
};

export type MultiOutletReportResponse = {
  byOutlet: MultiOutletRow[];
  comparison: {
    ranks: { outletId: string; outletName: string; totalSales: number }[];
    bestPerformingOutlet: { name: string; totalSales: number } | null;
    leastPerformingOutlet: { name: string; totalSales: number } | null;
  };
  summary: {
    grandTotalSales: number;
    grandTotalOrders: number;
    totalOutlets: number;
    activeOutlets: number;
  };
  byDay: { date: string; totalSales: number; byOutlet: Record<string, number> }[];
};
