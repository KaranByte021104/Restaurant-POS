import type { OrderStatus, OrderType, PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { ForbiddenError, NotFoundError } from "../utils/errors.js";
import { paymentNetCreditTowardOrderPaise } from "./billingService.js";
import { fromPaise } from "../utils/money.js";
import { round2 } from "./reports/report-money.js";

const SETTLED: PaymentStatus[] = ["paid", "completed"];

export type ShiftReportOrderRow = {
  invoiceNumber: string | null;
  tableNameOrMode: string;
  totalAmount: number;
  paymentMode: string;
  completedAt: string;
};

export type ShiftReportStaffRow = {
  staffId: string;
  staffName: string;
  orderCount: number;
  salesTotal: number;
};

export type ShiftReportData = {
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
  orders: ShiftReportOrderRow[];
  ordersTotalCount: number;
  ordersPage: number;
  ordersPageSize: number;
  staffActivity: ShiftReportStaffRow[];
  expensesSummary: {
    totalCount: number;
    totalAmount: number;
    items: Array<{ recordedAt: string; category: string; amount: number; description: string }>;
  };
  purchasesSummary: {
    totalCount: number;
    totalAmount: number;
    items: Array<{ createdAt: string; poNumber: string; supplierName: string; status: string; totalAmount: number }>;
  };
  notes: string | null;
};

function serviceModeLabel(t: OrderType): string {
  if (t === "dine_in") return "Dine-in";
  if (t === "takeaway") return "Takeaway";
  return "Delivery";
}

function tableNameOrMode(order: { orderType: OrderType; table: { name: string } | null }): string {
  if (order.orderType === "dine_in") return order.table?.name?.trim() || "Table";
  return serviceModeLabel(order.orderType);
}

function paymentModeLabel(method: PaymentMethod, custom: string | null): string {
  if (method === "custom" && custom?.trim()) return custom.trim();
  const m: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    upi: "UPI",
    wallet: "Wallet",
    bnpl: "BNPL",
    voucher: "Voucher",
    custom: "Custom",
  };
  return m[method] ?? method;
}

function formatDurationMs(ms: number): string {
  if (ms <= 0) return "0h 0m";
  const totalM = Math.round(ms / 60_000);
  const h = Math.floor(totalM / 60);
  const m = totalM % 60;
  return `${h}h ${m}m`;
}

function dominantPaymentMode(
  payments: Array<{
    method: PaymentMethod;
    customModeName: string | null;
    isTip: boolean;
    status: PaymentStatus;
    amount: Prisma.Decimal;
    changeReturned: Prisma.Decimal;
    refunds: Array<{ amount: Prisma.Decimal }>;
  }>,
): string {
  const usable = payments.filter((p) => !p.isTip && SETTLED.includes(p.status));
  if (usable.length === 0) return "—";
  let best = usable[0]!;
  let bestNet = paymentNetCreditTowardOrderPaise({
    method: best.method,
    amount: best.amount,
    changeReturned: best.changeReturned,
    refunds: best.refunds,
  });
  for (const p of usable.slice(1)) {
    const net = paymentNetCreditTowardOrderPaise({
      method: p.method,
      amount: p.amount,
      changeReturned: p.changeReturned,
      refunds: p.refunds,
    });
    if (net > bestNet) {
      best = p;
      bestNet = net;
    }
  }
  return paymentModeLabel(best.method, best.customModeName);
}

function completedAtForOrder(o: { billedAt: Date | null; updatedAt: Date; status: OrderStatus }): string {
  if (o.status === "completed" || o.status === "billed") {
    return (o.billedAt ?? o.updatedAt).toISOString();
  }
  return o.updatedAt.toISOString();
}

const ORDERS_PAGE_SIZE = 100;

/**
 * Full shift report payload for PDF / UI (Sprint 18). Shift must belong to outlet and be closed.
 * Used by BullMQ workers (no JWT user).
 */
export async function getShiftReportDataInternal(
  app: FastifyInstance,
  outletId: string,
  shiftId: string,
  ordersPage: number = 1,
): Promise<ShiftReportData> {
  const shift = await app.prisma.shift.findFirst({
    where: { id: shiftId, outletId, status: "closed", isActive: true },
    include: {
      register: { select: { name: true } },
      outlet: { select: { name: true } },
      staff: { select: { id: true, fullName: true } },
    },
  });
  if (!shift) throw new NotFoundError("Shift not found or not closed");

  const page = Math.max(1, ordersPage);
  const skip = (page - 1) * ORDERS_PAGE_SIZE;

  const [ordersAllCount, ordersPageRows, allOrdersForAgg, tipPaymentsAgg] = await Promise.all([
    app.prisma.order.count({
      where: { shiftId, outletId, isActive: true, status: { not: "cancelled" } },
    }),
    app.prisma.order.findMany({
      where: { shiftId, outletId, isActive: true, status: { not: "cancelled" } },
      orderBy: { createdAt: "asc" },
      skip,
      take: ORDERS_PAGE_SIZE,
      include: {
        table: { select: { name: true } },
        payments: {
          where: { isActive: true },
          include: { refunds: { where: { isActive: true } } },
        },
      },
    }),
    app.prisma.order.findMany({
      where: { shiftId, outletId, isActive: true, status: { not: "cancelled" } },
      select: {
        id: true,
        orderType: true,
        grandTotal: true,
        discountTotal: true,
        taxTotal: true,
        tipAmount: true,
        staffId: true,
        staff: { select: { fullName: true } },
        payments: {
          where: { isActive: true, status: { in: SETTLED } },
          include: { refunds: { where: { isActive: true } } },
        },
      },
    }),
    app.prisma.payment.aggregate({
      where: {
        isTip: true,
        isActive: true,
        status: { in: SETTLED },
        order: { shiftId, outletId, isActive: true },
      },
      _sum: { amount: true },
    }),
  ]);

  const byMode = new Map<OrderType, { orderCount: number; salesTotal: number }>();
  for (const t of ["dine_in", "takeaway", "delivery"] as const) {
    byMode.set(t, { orderCount: 0, salesTotal: 0 });
  }
  let totalDiscounts = 0;
  let totalTax = 0;
  let sumOrderTipAmount = 0;
  const payModeAmounts = new Map<string, number>();

  const staffMap = new Map<string, { orderCount: number; salesTotal: number }>();

  for (const o of allOrdersForAgg) {
    const slot = byMode.get(o.orderType);
    if (slot) {
      slot.orderCount += 1;
      slot.salesTotal += Number(o.grandTotal);
    }
    totalDiscounts += Number(o.discountTotal);
    totalTax += Number(o.taxTotal);
    sumOrderTipAmount += Number(o.tipAmount);

    for (const p of o.payments) {
      if (p.isTip) continue;
      const net = fromPaise(
        paymentNetCreditTowardOrderPaise({
          method: p.method,
          amount: p.amount,
          changeReturned: p.changeReturned,
          refunds: p.refunds,
        }),
      );
      const label = paymentModeLabel(p.method, p.customModeName);
      payModeAmounts.set(label, round2((payModeAmounts.get(label) ?? 0) + net));
    }

    if (o.staffId) {
      const cur = staffMap.get(o.staffId) ?? { orderCount: 0, salesTotal: 0 };
      cur.orderCount += 1;
      cur.salesTotal += Number(o.grandTotal);
      staffMap.set(o.staffId, cur);
    }
  }

  const tipPayTotal = Number(tipPaymentsAgg._sum.amount ?? 0);
  const totalTips = round2(tipPayTotal > 0 ? tipPayTotal : sumOrderTipAmount);

  const openerId = shift.staffId;
  const opener = shift.staff;

  const otherStaffIds = [...staffMap.keys()].filter((id) => id !== openerId);
  const staffRows =
    otherStaffIds.length > 0
      ? await app.prisma.staff.findMany({
          where: { id: { in: otherStaffIds } },
          select: { id: true, fullName: true },
        })
      : [];
  const nameById = new Map(staffRows.map((s) => [s.id, s.fullName]));

  const staffActivity: ShiftReportStaffRow[] = otherStaffIds.map((sid) => {
    const v = staffMap.get(sid)!;
    return {
      staffId: sid,
      staffName: nameById.get(sid) ?? "Staff",
      orderCount: v.orderCount,
      salesTotal: round2(v.salesTotal),
    };
  });
  staffActivity.sort((a, b) => b.salesTotal - a.salesTotal);

  const summaryJson = shift.summary as { cash_variance?: number; notes?: string | null } | null;
  const cashVar = summaryJson?.cash_variance ?? null;
  const notes = summaryJson?.notes ?? null;

  const duration =
    shift.closedAt != null ? formatDurationMs(shift.closedAt.getTime() - shift.openedAt.getTime()) : null;

  const rangeEnd = shift.closedAt ?? new Date();
  const [expenseRows, purchaseRows] = await Promise.all([
    app.prisma.pettyCash.findMany({
      where: {
        outletId,
        isActive: true,
        recordedAt: { gte: shift.openedAt, lte: rangeEnd },
      },
      orderBy: { recordedAt: "desc" },
      take: 200,
      select: {
        recordedAt: true,
        category: true,
        amount: true,
        description: true,
      },
    }),
    app.prisma.purchaseOrder.findMany({
      where: {
        outletId,
        isActive: true,
        createdAt: { gte: shift.openedAt, lte: rangeEnd },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        supplier: { select: { name: true } },
      },
    }),
  ]);

  const expenseTotalAmount = round2(expenseRows.reduce((sum, row) => sum + Number(row.amount), 0));
  const purchaseTotalAmount = round2(purchaseRows.reduce((sum, row) => sum + Number(row.totalAmount), 0));

  return {
    shiftId: shift.id,
    registerName: shift.register.name,
    outletName: shift.outlet.name,
    staffName: opener?.fullName ?? null,
    startedAt: shift.openedAt.toISOString(),
    endedAt: shift.closedAt?.toISOString() ?? null,
    duration,
    openingFloat: Number(shift.openingCash),
    closingFloat: shift.closingCash != null ? Number(shift.closingCash) : null,
    cashVariance: cashVar,
    salesSummary: {
      totalOrders: allOrdersForAgg.length,
      totalSales: round2(allOrdersForAgg.reduce((s, o) => s + Number(o.grandTotal), 0)),
      byServiceMode: (["dine_in", "takeaway", "delivery"] as const).map((mode) => {
        const x = byMode.get(mode)!;
        return {
          mode: serviceModeLabel(mode),
          orderCount: x.orderCount,
          salesTotal: round2(x.salesTotal),
        };
      }),
      byPaymentMode: [...payModeAmounts.entries()].map(([mode, amount]) => ({ mode, amount })),
      totalDiscounts: round2(totalDiscounts),
      totalTax: round2(totalTax),
      totalTips,
    },
    orders: ordersPageRows.map((o) => ({
      invoiceNumber: o.gstInvoiceNumber,
      tableNameOrMode: tableNameOrMode(o),
      totalAmount: round2(Number(o.grandTotal)),
      paymentMode: dominantPaymentMode(o.payments),
      completedAt: completedAtForOrder(o),
    })),
    ordersTotalCount: ordersAllCount,
    ordersPage: page,
    ordersPageSize: ORDERS_PAGE_SIZE,
    staffActivity,
    expensesSummary: {
      totalCount: expenseRows.length,
      totalAmount: expenseTotalAmount,
      items: expenseRows.map((row) => ({
        recordedAt: row.recordedAt.toISOString(),
        category: row.category,
        amount: round2(Number(row.amount)),
        description: row.description,
      })),
    },
    purchasesSummary: {
      totalCount: purchaseRows.length,
      totalAmount: purchaseTotalAmount,
      items: purchaseRows.map((row) => ({
        createdAt: row.createdAt.toISOString(),
        poNumber: row.poNumber,
        supplierName: row.supplier.name,
        status: row.status,
        totalAmount: round2(Number(row.totalAmount)),
      })),
    },
    notes,
  };
}

export async function getShiftReportData(
  app: FastifyInstance,
  user: JwtUser,
  shiftId: string,
  ordersPage: number = 1,
): Promise<ShiftReportData> {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");
  return getShiftReportDataInternal(app, user.outlet_id, shiftId, ordersPage);
}
