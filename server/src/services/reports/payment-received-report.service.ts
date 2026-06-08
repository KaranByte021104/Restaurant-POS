import { Prisma, type PaymentMethod } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { csvRow, reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

type PaymentRow = {
  paymentId: string;
  orderId: string;
  invoiceNumber: string | null;
  paymentMode: string;
  amount: Prisma.Decimal;
  gatewayReference: string | null;
  recordedByName: string | null;
  recordedAt: Date | null;
  paidAt: Date | null;
  createdAt: Date;
  isTip: boolean;
  refundTotal: Prisma.Decimal | null;
};

function basePaymentSql(tz: string, outletId: string, bounds: ReportDateRangeBounds) {
  return Prisma.sql`
    FROM "Payment" p
    INNER JOIN "Order" o ON o."id" = p."orderId"
    LEFT JOIN "Staff" s ON s."id" = p."recordedById"
    LEFT JOIN (
      SELECT r."paymentId", SUM(r."amount") AS refund_sum
      FROM "Refund" r
      WHERE r."isActive" = true
      GROUP BY r."paymentId"
    ) rf ON rf."paymentId" = p."id"
    WHERE o."outletId" = ${outletId}
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND p."isActive" = true
      AND p."status"::text IN ('paid', 'completed')
      AND (COALESCE(p."recordedAt", p."paidAt", p."createdAt") AT TIME ZONE ${tz})::date
          BETWEEN ${bounds.dateFrom}::date AND ${bounds.dateTo}::date
  `;
}

export async function getPaymentReceivedSummary(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const tz = assertSafeIanaTimeZone(timezone);
  const [row] = await app.prisma.$queryRaw<
    {
      tips: Prisma.Decimal | null;
      cash: Prisma.Decimal | null;
      card: Prisma.Decimal | null;
      upi: Prisma.Decimal | null;
      wallet: Prisma.Decimal | null;
      bnpl: Prisma.Decimal | null;
      voucher: Prisma.Decimal | null;
      custom: Prisma.Decimal | null;
      refundSum: Prisma.Decimal | null;
      gross: Prisma.Decimal | null;
    }[]
  >`
    SELECT
      SUM(CASE WHEN p."isTip" THEN p."amount" ELSE 0 END) AS tips,
      SUM(CASE WHEN NOT p."isTip" AND p."method"::text = 'cash' THEN p."amount" ELSE 0 END) AS cash,
      SUM(CASE WHEN NOT p."isTip" AND p."method"::text = 'card' THEN p."amount" ELSE 0 END) AS card,
      SUM(CASE WHEN NOT p."isTip" AND p."method"::text = 'upi' THEN p."amount" ELSE 0 END) AS upi,
      SUM(CASE WHEN NOT p."isTip" AND p."method"::text = 'wallet' THEN p."amount" ELSE 0 END) AS wallet,
      SUM(CASE WHEN NOT p."isTip" AND p."method"::text = 'bnpl' THEN p."amount" ELSE 0 END) AS bnpl,
      SUM(CASE WHEN NOT p."isTip" AND p."method"::text = 'voucher' THEN p."amount" ELSE 0 END) AS voucher,
      SUM(CASE WHEN NOT p."isTip" AND p."method"::text = 'custom' THEN p."amount" ELSE 0 END) AS custom,
      COALESCE(SUM(rf.refund_sum), 0) AS "refundSum",
      SUM(p."amount") AS gross
    ${basePaymentSql(tz, outletId, bounds)}
  `;
  const r = row ?? {
    tips: null,
    cash: null,
    card: null,
    upi: null,
    wallet: null,
    bnpl: null,
    voucher: null,
    custom: null,
    refundSum: null,
    gross: null,
  };
  const totalTips = round2(Number(r.tips ?? 0));
  const totalRefunds = round2(Number(r.refundSum ?? 0));
  const gross = round2(Number(r.gross ?? 0));
  const byMode: Record<PaymentMethod, number> = {
    cash: round2(Number(r.cash ?? 0)),
    card: round2(Number(r.card ?? 0)),
    upi: round2(Number(r.upi ?? 0)),
    wallet: round2(Number(r.wallet ?? 0)),
    bnpl: round2(Number(r.bnpl ?? 0)),
    voucher: round2(Number(r.voucher ?? 0)),
    custom: round2(Number(r.custom ?? 0)),
  };
  return {
    byMode,
    totalTips,
    totalRefunds,
    netAmount: round2(gross - totalRefunds),
  };
}

export async function countPaymentReceived(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
): Promise<number> {
  const tz = assertSafeIanaTimeZone(timezone);
  const [c] = await app.prisma.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n
    ${basePaymentSql(tz, outletId, bounds)}
  `;
  return Number(c?.n ?? 0n);
}

export async function listPaymentReceivedPage(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
  skip: number,
  take: number,
): Promise<PaymentRow[]> {
  const tz = assertSafeIanaTimeZone(timezone);
  return app.prisma.$queryRaw<PaymentRow[]>`
    SELECT
      p."id" AS "paymentId",
      p."orderId" AS "orderId",
      o."gstInvoiceNumber" AS "invoiceNumber",
      p."method"::text AS "paymentMode",
      p."amount" AS "amount",
      p."referenceId" AS "gatewayReference",
      s."fullName" AS "recordedByName",
      p."recordedAt" AS "recordedAt",
      p."paidAt" AS "paidAt",
      p."createdAt" AS "createdAt",
      p."isTip" AS "isTip",
      rf.refund_sum AS "refundTotal"
    ${basePaymentSql(tz, outletId, bounds)}
    ORDER BY COALESCE(p."recordedAt", p."paidAt", p."createdAt") DESC
    OFFSET ${skip} LIMIT ${take}
  `;
}

function mapPaymentRow(r: PaymentRow) {
  const refundTotal = Number(r.refundTotal ?? 0);
  return {
    paymentId: r.paymentId,
    orderId: r.orderId,
    invoiceNumber: r.invoiceNumber,
    paymentMode: r.paymentMode as PaymentMethod,
    amount: round2(Number(r.amount)),
    gatewayReference: r.gatewayReference,
    recordedBy: r.recordedByName,
    recordedAt: (r.recordedAt ?? r.paidAt ?? r.createdAt).toISOString(),
    isTip: r.isTip,
    isRefunded: refundTotal > 0,
  };
}

export async function listPaymentReceivedReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
  page: number,
  pageSize: number,
) {
  const skip = (page - 1) * pageSize;
  const [total, summary, rows] = await Promise.all([
    countPaymentReceived(app, outletId, timezone, bounds),
    getPaymentReceivedSummary(app, outletId, timezone, bounds),
    listPaymentReceivedPage(app, outletId, timezone, bounds, skip, pageSize),
  ]);
  return { page, pageSize, total, summary, items: rows.map(mapPaymentRow) };
}

export async function* iteratePaymentReceivedCsv(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
): AsyncGenerator<string, void, unknown> {
  const headers = [
    "paymentId",
    "orderId",
    "invoiceNumber",
    "paymentMode",
    "amount",
    "gatewayReference",
    "recordedBy",
    "recordedAt",
    "isTip",
    "isRefunded",
  ];
  yield csvRow(headers);
  const take = 300;
  let skip = 0;
  for (;;) {
    const rows = await listPaymentReceivedPage(app, outletId, timezone, bounds, skip, take);
    if (rows.length === 0) break;
    for (const r of rows) {
      const m = mapPaymentRow(r);
      yield csvRow([
        m.paymentId,
        m.orderId,
        m.invoiceNumber,
        m.paymentMode,
        m.amount,
        m.gatewayReference,
        m.recordedBy,
        m.recordedAt,
        m.isTip,
        m.isRefunded,
      ]);
    }
    skip += take;
  }
}

export function paymentReceivedPageToCsv(items: ReturnType<typeof mapPaymentRow>[]): string {
  const headers = [
    "paymentId",
    "orderId",
    "invoiceNumber",
    "paymentMode",
    "amount",
    "gatewayReference",
    "recordedBy",
    "recordedAt",
    "isTip",
    "isRefunded",
  ];
  const rows = items.map((m) => [
    m.paymentId,
    m.orderId,
    m.invoiceNumber,
    m.paymentMode,
    m.amount,
    m.gatewayReference,
    m.recordedBy,
    m.recordedAt,
    m.isTip,
    m.isRefunded,
  ]);
  return reportToCsv(headers, rows);
}
