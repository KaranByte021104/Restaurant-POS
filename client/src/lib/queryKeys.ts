export const queryKeys = {
  auth: {
    root: ["auth"] as const,
    pinRoles: (outletId: string) => ["auth", "pin-roles", outletId] as const,
  },
  settings: {
    permissions: {
      all: ["settings", "permissions"] as const,
      detail: (merchantId: string) => ["settings", "permissions", merchantId] as const,
    },
    shop: {
      all: ["settings", "shop"] as const,
      detail: (merchantId: string) => ["settings", "shop", merchantId] as const,
    },
    preferences: {
      all: ["settings", "preferences"] as const,
      detail: (outletId: string) => ["settings", "preferences", outletId] as const,
    },
    outlets: {
      all: ["settings", "outlets"] as const,
      detail: (id: string) => ["settings", "outlets", id] as const,
      hours: (id: string) => ["settings", "outlets", id, "hours"] as const,
    },
    registers: {
      list: ["settings", "registers"] as const,
    },
    staff: {
      list: ["settings", "staff"] as const,
      detail: (id: string) => ["settings", "staff", id] as const,
    },
    /** Sprint 14 — outlet-scoped settings lists */
    taxGroups: (outletId: string) => ["taxGroups", outletId] as const,
    additionalCharges: (outletId: string) => ["additionalCharges", outletId] as const,
    promoRules: (outletId: string) => ["promoRules", outletId] as const,
    customFields: (outletId: string) => ["customFields", outletId] as const,
  },
  loyaltyTiers: (merchantId: string) => ["loyaltyTiers", merchantId] as const,
  menu: {
    categories: (outletId: string) => ["menu", "categories", outletId] as const,
    items: (outletId: string) => ["menu", "items", outletId] as const,
    itemDetail: (itemId: string) => ["menu", "item", itemId] as const,
    addonGroups: (outletId: string) => ["menu", "addonGroups", outletId] as const,
    taxGroups: (merchantId: string) => ["menu", "taxGroups", merchantId] as const,
  },
  orders: {
    list: (outletId: string) => ["orders", "list", outletId] as const,
    active: (outletId: string) => ["orders", "active", outletId] as const,
    staffPickablePromos: (outletId: string) => ["orders", "staffPickablePromos", outletId] as const,
    detail: (orderId: string) => ["orders", "detail", orderId] as const,
    /** Bill preview / breakdown for an order (Sprint 7). */
    bill: (orderId: string) => ["orders", "bill", orderId] as const,
    /** Recorded payments + remaining balance (Sprint 8). */
    payments: (orderId: string) => ["orders", "payments", orderId] as const,
    /** Sprint 18 — GST invoice JSON (24h stale time). */
    invoiceData: (orderId: string) => ["orders", "invoice", orderId] as const,
  },
  shifts: {
    current: ["shifts", "current"] as const,
    /** Sprint 18 — full shift report payload for PDF. */
    report: (shiftId: string) => ["shifts", "report", shiftId] as const,
  },
  timeClock: {
    me: ["time-clock", "me"] as const,
    onFloor: ["time-clock", "on-floor"] as const,
  },
  reservations: {
    list: (outletId: string, date: string) => ["reservations", outletId, date] as const,
    calendar: (outletId: string, month: string) => ["reservationsCalendar", outletId, month] as const,
    availability: (outletId: string, date: string, partySize: number, duration: number) =>
      ["reservationsAvailability", outletId, date, partySize, duration] as const,
    detail: (reservationId: string) => ["reservation", reservationId] as const,
    noShowReport: (outletId: string, from: string, to: string) => ["reservationsNoShow", outletId, from, to] as const,
  },
  customers: (merchantId: string, filters: string) => ["customers", merchantId, filters] as const,
  customerDetail: (customerId: string) => ["customerDetail", customerId] as const,
  customerSearch: (merchantId: string, q: string) => ["customerSearch", merchantId, q] as const,
  loyaltyTransactions: (customerId: string) => ["loyaltyTransactions", customerId] as const,
  receipts: {
    list: (outletId: string, params: string) => ["receipts", "list", outletId, params] as const,
  },
  tables: (outletId: string) => ["tables", outletId] as const,
  kitchen: {
    queue: (outletId: string, station: string) => ["kitchen", "queue", outletId, station] as const,
  },
  reports: {
    dailySales: (outletId: string, from: string, to: string) => ["reports", "dailySales", outletId, from, to] as const,
    paymentReceived: (outletId: string, from: string, to: string) =>
      ["reports", "paymentReceived", outletId, from, to] as const,
    dailyPayments: (outletId: string, from: string, to: string) => ["reports", "dailyPayments", outletId, from, to] as const,
    productWise: (outletId: string, from: string, to: string, sortBy: string) =>
      ["reports", "productWise", outletId, from, to, sortBy] as const,
    taxes: (outletId: string, from: string, to: string) => ["reports", "taxes", outletId, from, to] as const,
    invoices: (outletId: string, from: string, to: string, fk: string) =>
      ["reports", "invoices", outletId, from, to, fk] as const,
    shift: (outletId: string, from: string, to: string, fk: string) =>
      ["reports", "shift", outletId, from, to, fk] as const,
    expenses: (outletId: string, from: string, to: string) =>
      ["reports", "expenses", outletId, from, to] as const,
    staffTips: (outletId: string, from: string, to: string, staffId: string) =>
      ["reports", "staffTips", outletId, from, to, staffId] as const,
    staffCommission: (outletId: string, from: string, to: string) =>
      ["reports", "staffCommission", outletId, from, to] as const,
    waste: (outletId: string, from: string, to: string) => ["reports", "waste", outletId, from, to] as const,
    recipeCostingPeriod: (outletId: string, from: string, to: string) =>
      ["reports", "recipeCostingPeriod", outletId, from, to] as const,
    customers: (outletId: string, from: string, to: string) =>
      ["reports", "customers", outletId, from, to] as const,
    multiOutlet: (merchantId: string, from: string, to: string) =>
      ["reports", "multiOutlet", merchantId, from, to] as const,
  },
  inventory: {
    items: (outletId: string) => ["inventory", "items", outletId] as const,
    itemDetail: (itemId: string) => ["inventory", "item", itemId] as const,
    batches: (itemId: string) => ["inventory", "batches", itemId] as const,
    movements: (outletId: string, filters: string) => ["inventory", "movements", outletId, filters] as const,
    alerts: (outletId: string) => ["inventory", "alerts", outletId] as const,
    recipeBom: (menuItemId: string) => ["inventory", "recipeBom", menuItemId] as const,
    recipeCostingReport: (outletId: string) => ["inventory", "recipeCosting", outletId] as const,
    suppliers: (merchantId: string, searchQ = "") => ["inventory", "suppliers", merchantId, searchQ] as const,
    supplierDetail: (supplierId: string) => ["inventory", "supplier", supplierId] as const,
    purchaseOrders: (outletId: string, filters: string) => ["inventory", "purchaseOrders", outletId, filters] as const,
    purchaseOrderDetail: (poId: string) => ["inventory", "purchaseOrder", poId] as const,
    pettyCash: (outletId: string, filters: string) => ["inventory", "pettyCash", outletId, filters] as const,
    pettyCashCategories: (outletId: string) => ["inventory", "pettyCashCategories", outletId] as const,
    expiryReport: (outletId: string) => ["inventory", "expiryReport", outletId] as const,
  },
  /** Sprint 16 — owner dashboard (merchant-scoped). */
  dashboardOverview: (merchantId: string) => ["dashboard", "overview", merchantId] as const,
  dashboardSummary: (merchantId: string, period: string) => ["dashboard", "summary", merchantId, period] as const,
  dashboardChart: (merchantId: string) => ["dashboard", "chart", merchantId] as const,
  dashboardTopProducts: (merchantId: string) => ["dashboard", "topProducts", merchantId] as const,
  dashboardActivity: (merchantId: string) => ["dashboard", "activity", merchantId] as const,
  dashboardOutletsStatus: (merchantId: string) => ["dashboard", "outletsStatus", merchantId] as const,
} as const;
