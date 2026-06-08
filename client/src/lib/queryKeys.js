export const queryKeys = {
    auth: {
        root: ["auth"],
        pinRoles: (outletId) => ["auth", "pin-roles", outletId],
    },
    settings: {
        permissions: {
            all: ["settings", "permissions"],
            detail: (merchantId) => ["settings", "permissions", merchantId],
        },
        shop: {
            all: ["settings", "shop"],
            detail: (merchantId) => ["settings", "shop", merchantId],
        },
        preferences: {
            all: ["settings", "preferences"],
            detail: (outletId) => ["settings", "preferences", outletId],
        },
        outlets: {
            all: ["settings", "outlets"],
            detail: (id) => ["settings", "outlets", id],
            hours: (id) => ["settings", "outlets", id, "hours"],
        },
        registers: {
            list: ["settings", "registers"],
        },
        staff: {
            list: ["settings", "staff"],
            detail: (id) => ["settings", "staff", id],
        },
        /** Sprint 14 — outlet-scoped settings lists */
        taxGroups: (outletId) => ["taxGroups", outletId],
        additionalCharges: (outletId) => ["additionalCharges", outletId],
        promoRules: (outletId) => ["promoRules", outletId],
        customFields: (outletId) => ["customFields", outletId],
    },
    loyaltyTiers: (merchantId) => ["loyaltyTiers", merchantId],
    menu: {
        categories: (outletId) => ["menu", "categories", outletId],
        items: (outletId) => ["menu", "items", outletId],
        itemDetail: (itemId) => ["menu", "item", itemId],
        addonGroups: (outletId) => ["menu", "addonGroups", outletId],
        taxGroups: (merchantId) => ["menu", "taxGroups", merchantId],
    },
    orders: {
        list: (outletId) => ["orders", "list", outletId],
        active: (outletId) => ["orders", "active", outletId],
        staffPickablePromos: (outletId) => ["orders", "staffPickablePromos", outletId],
        detail: (orderId) => ["orders", "detail", orderId],
        /** Bill preview / breakdown for an order (Sprint 7). */
        bill: (orderId) => ["orders", "bill", orderId],
        /** Recorded payments + remaining balance (Sprint 8). */
        payments: (orderId) => ["orders", "payments", orderId],
        /** Sprint 18 — GST invoice JSON (24h stale time). */
        invoiceData: (orderId) => ["orders", "invoice", orderId],
    },
    shifts: {
        current: ["shifts", "current"],
        /** Sprint 18 — full shift report payload for PDF. */
        report: (shiftId) => ["shifts", "report", shiftId],
    },
    timeClock: {
        me: ["time-clock", "me"],
        onFloor: ["time-clock", "on-floor"],
    },
    reservations: {
        list: (outletId, date) => ["reservations", outletId, date],
        calendar: (outletId, month) => ["reservationsCalendar", outletId, month],
        availability: (outletId, date, partySize, duration) => ["reservationsAvailability", outletId, date, partySize, duration],
        detail: (reservationId) => ["reservation", reservationId],
        noShowReport: (outletId, from, to) => ["reservationsNoShow", outletId, from, to],
    },
    customers: (merchantId, filters) => ["customers", merchantId, filters],
    customerDetail: (customerId) => ["customerDetail", customerId],
    customerSearch: (merchantId, q) => ["customerSearch", merchantId, q],
    loyaltyTransactions: (customerId) => ["loyaltyTransactions", customerId],
    receipts: {
        list: (outletId, params) => ["receipts", "list", outletId, params],
    },
    tables: (outletId) => ["tables", outletId],
    kitchen: {
        queue: (outletId, station) => ["kitchen", "queue", outletId, station],
    },
    reports: {
        dailySales: (outletId, from, to) => ["reports", "dailySales", outletId, from, to],
        paymentReceived: (outletId, from, to) => ["reports", "paymentReceived", outletId, from, to],
        dailyPayments: (outletId, from, to) => ["reports", "dailyPayments", outletId, from, to],
        productWise: (outletId, from, to, sortBy) => ["reports", "productWise", outletId, from, to, sortBy],
        taxes: (outletId, from, to) => ["reports", "taxes", outletId, from, to],
        invoices: (outletId, from, to, fk) => ["reports", "invoices", outletId, from, to, fk],
        shift: (outletId, from, to, fk) => ["reports", "shift", outletId, from, to, fk],
        expenses: (outletId, from, to) => ["reports", "expenses", outletId, from, to],
        staffTips: (outletId, from, to, staffId) => ["reports", "staffTips", outletId, from, to, staffId],
        staffCommission: (outletId, from, to) => ["reports", "staffCommission", outletId, from, to],
        waste: (outletId, from, to) => ["reports", "waste", outletId, from, to],
        recipeCostingPeriod: (outletId, from, to) => ["reports", "recipeCostingPeriod", outletId, from, to],
        customers: (outletId, from, to) => ["reports", "customers", outletId, from, to],
        multiOutlet: (merchantId, from, to) => ["reports", "multiOutlet", merchantId, from, to],
    },
    inventory: {
        items: (outletId) => ["inventory", "items", outletId],
        itemDetail: (itemId) => ["inventory", "item", itemId],
        batches: (itemId) => ["inventory", "batches", itemId],
        movements: (outletId, filters) => ["inventory", "movements", outletId, filters],
        alerts: (outletId) => ["inventory", "alerts", outletId],
        recipeBom: (menuItemId) => ["inventory", "recipeBom", menuItemId],
        recipeCostingReport: (outletId) => ["inventory", "recipeCosting", outletId],
        suppliers: (merchantId, searchQ = "") => ["inventory", "suppliers", merchantId, searchQ],
        supplierDetail: (supplierId) => ["inventory", "supplier", supplierId],
        purchaseOrders: (outletId, filters) => ["inventory", "purchaseOrders", outletId, filters],
        purchaseOrderDetail: (poId) => ["inventory", "purchaseOrder", poId],
        pettyCash: (outletId, filters) => ["inventory", "pettyCash", outletId, filters],
        pettyCashCategories: (outletId) => ["inventory", "pettyCashCategories", outletId],
        expiryReport: (outletId) => ["inventory", "expiryReport", outletId],
    },
    /** Sprint 16 — owner dashboard (merchant-scoped). */
    dashboardOverview: (merchantId) => ["dashboard", "overview", merchantId],
    dashboardSummary: (merchantId, period) => ["dashboard", "summary", merchantId, period],
    dashboardChart: (merchantId) => ["dashboard", "chart", merchantId],
    dashboardTopProducts: (merchantId) => ["dashboard", "topProducts", merchantId],
    dashboardActivity: (merchantId) => ["dashboard", "activity", merchantId],
    dashboardOutletsStatus: (merchantId) => ["dashboard", "outletsStatus", merchantId],
};
