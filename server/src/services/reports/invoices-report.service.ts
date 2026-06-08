import type { OrderType, PaymentMethod, Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { csvRow, reportToCsv } from "../../utils/reportExport";
import { round2 } from "./report-money.js";
import { finalizedSalesOrdersWhere } from "./report-orders.js";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { ValidationError } from "../../utils/errors";

const SETTLED = ["paid", "completed"] as const;

export type InvoicesReportFilters = {
  serviceMode?: OrderType;
  paymentMode?: PaymentMethod;
  staffId?: string;
  minAmount?: number;
  maxAmount?: number;
  billNumber?: string;
};

function paymentModesLabel(
  payments: { method: string; isTip: boolean; status: string }[],
): string {
  const modes = payments
    .filter((p) => !p.isTip && SETTLED.includes(p.status as (typeof SETTLED)[number]))
    .map((p) => p.method);
  return [...new Set(modes)].join(", ");
}

export function buildInvoicesReportWhere(
  outletId: string,
  bounds: ReportDateRangeBounds,
  filters: InvoicesReportFilters,
): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {
    ...finalizedSalesOrdersWhere(outletId, bounds, "billedAt"),
  };
  if (filters.serviceMode) where.orderType = filters.serviceMode;
  if (filters.staffId) where.staffId = filters.staffId;
  if (filters.minAmount !== undefined || filters.maxAmount !== undefined) {
    where.grandTotal = {};
    if (filters.minAmount !== undefined) where.grandTotal.gte = filters.minAmount;
    if (filters.maxAmount !== undefined) where.grandTotal.lte = filters.maxAmount;
  }
  if (filters.paymentMode) {
    where.payments = {
      some: {
        isActive: true,
        isTip: false,
        method: filters.paymentMode,
        status: { in: [...SETTLED] },
      },
    };
  }
  if (filters.billNumber?.trim()) {
    where.gstInvoiceNumber = { contains: filters.billNumber.trim(), mode: "insensitive" };
  }
  return where;
}

function parseOrderType(raw: string | undefined): OrderType | undefined {
  if (!raw) return undefined;
  if (raw === "dine_in" || raw === "takeaway" || raw === "delivery") return raw;
  throw new ValidationError(`Invalid serviceMode: ${raw}`);
}

function parsePaymentMethod(raw: string | undefined): PaymentMethod | undefined {
  if (!raw) return undefined;
  const allowed: PaymentMethod[] = [
    "cash",
    "card",
    "upi",
    "wallet",
    "bnpl",
    "voucher",
    "custom",
  ];
  if (allowed.includes(raw as PaymentMethod)) return raw as PaymentMethod;
  throw new ValidationError(`Invalid paymentMode: ${raw}`);
}

export function parseInvoicesQueryFilters(q: Record<string, string | undefined>): InvoicesReportFilters {
  const minAmount = q.minAmount !== undefined ? Number(q.minAmount) : undefined;
  const maxAmount = q.maxAmount !== undefined ? Number(q.maxAmount) : undefined;
  if (minAmount !== undefined && (Number.isNaN(minAmount) || minAmount < 0)) {
    throw new ValidationError("minAmount must be a non-negative number");
  }
  if (maxAmount !== undefined && (Number.isNaN(maxAmount) || maxAmount < 0)) {
    throw new ValidationError("maxAmount must be a non-negative number");
  }
  const serviceMode = parseOrderType(q.serviceMode ?? q.channelMode);
  return {
    serviceMode,
    paymentMode: parsePaymentMethod(q.paymentMode),
    staffId: q.staffId?.trim() || undefined,
    minAmount,
    maxAmount,
    billNumber: q.billNumber?.trim() || undefined,
  };
}

export type InvoiceReportRow = {
  invoiceNumber: string | null;
  orderId: string;
  createdAt: string;
  serviceMode: OrderType;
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

function mapOrderToInvoiceRow(o: {
  id: string;
  gstInvoiceNumber: string | null;
  createdAt: Date;
  orderType: OrderType;
  status: string;
  subtotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  additionalChargesAmount: Prisma.Decimal;
  tipAmount: Prisma.Decimal;
  grandTotal: Prisma.Decimal;
  table: { name: string } | null;
  customer: { fullName: string; phone: string } | null;
  staff: { fullName: string } | null;
  payments: { method: string; isTip: boolean; status: string }[];
}): InvoiceReportRow {
  return {
    invoiceNumber: o.gstInvoiceNumber,
    orderId: o.id,
    createdAt: o.createdAt.toISOString(),
    serviceMode: o.orderType,
    tableName: o.table?.name ?? null,
    customerName: o.customer?.fullName ?? null,
    customerMobile: o.customer?.phone ?? null,
    staffName: o.staff?.fullName ?? null,
    subtotal: round2(Number(o.subtotal)),
    discountAmount: round2(Number(o.discountTotal)),
    taxAmount: round2(Number(o.taxTotal)),
    additionalCharges: round2(Number(o.additionalChargesAmount)),
    tipAmount: round2(Number(o.tipAmount)),
    totalAmount: round2(Number(o.grandTotal)),
    paymentModes: paymentModesLabel(o.payments),
    status: o.status,
  };
}

const invoiceCsvHeaders = [
  "invoiceNumber",
  "orderId",
  "createdAt",
  "serviceMode",
  "tableName",
  "customerName",
  "customerMobile",
  "staffName",
  "subtotal",
  "discountAmount",
  "taxAmount",
  "additionalCharges",
  "tipAmount",
  "totalAmount",
  "paymentModes",
  "status",
] as const;

export function invoiceReportRowToCsvArray(r: InvoiceReportRow): unknown[] {
  return [
    r.invoiceNumber,
    r.orderId,
    r.createdAt,
    r.serviceMode,
    r.tableName,
    r.customerName,
    r.customerMobile,
    r.staffName,
    r.subtotal,
    r.discountAmount,
    r.taxAmount,
    r.additionalCharges,
    r.tipAmount,
    r.totalAmount,
    r.paymentModes,
    r.status,
  ];
}

export async function listInvoicesReport(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
  filters: InvoicesReportFilters,
  page: number,
  pageSize: number,
) {
  const where = buildInvoicesReportWhere(outletId, bounds, filters);
  const skip = (page - 1) * pageSize;
  const [total, orders] = await app.prisma.$transaction([
    app.prisma.order.count({ where }),
    app.prisma.order.findMany({
      where,
      orderBy: { billedAt: "desc" },
      skip,
      take: pageSize,
      include: {
        table: { select: { name: true } },
        customer: { select: { fullName: true, phone: true } },
        staff: { select: { fullName: true } },
        payments: { where: { isActive: true } },
      },
    }),
  ]);
  const items = orders.map(mapOrderToInvoiceRow);
  return { page, pageSize, total, items };
}

export async function* iterateInvoiceReportCsv(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
  filters: InvoicesReportFilters,
): AsyncGenerator<string, void, unknown> {
  yield csvRow([...invoiceCsvHeaders]);
  const where = buildInvoicesReportWhere(outletId, bounds, filters);
  const take = 200;
  let skip = 0;
  for (;;) {
    const orders = await app.prisma.order.findMany({
      where,
      orderBy: { billedAt: "desc" },
      skip,
      take,
      include: {
        table: { select: { name: true } },
        customer: { select: { fullName: true, phone: true } },
        staff: { select: { fullName: true } },
        payments: { where: { isActive: true } },
      },
    });
    if (orders.length === 0) break;
    for (const o of orders) {
      yield csvRow(invoiceReportRowToCsvArray(mapOrderToInvoiceRow(o)));
    }
    skip += take;
  }
}

export function invoicesReportSnapshotToCsv(items: InvoiceReportRow[]): string {
  return reportToCsv([...invoiceCsvHeaders], items.map(invoiceReportRowToCsvArray));
}
