import {
  differenceInCalendarDays,
  getISOWeek,
  getISOWeekYear,
  parseISO,
} from "date-fns";
import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { csvRow, reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

type DayMethodRow = {
  d: string;
  method: string;
  amt: Prisma.Decimal | null;
};

const METHODS = [
  "cash",
  "card",
  "upi",
  "wallet",
  "bnpl",
  "voucher",
  "custom",
] as const;

function emptyDayRow() {
  return {
    cash: 0,
    card: 0,
    upi: 0,
    wallet: 0,
    bnpl: 0,
    voucher: 0,
    custom: 0,
    total: 0,
  };
}

export async function getDailyPaymentsReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const tz = assertSafeIanaTimeZone(timezone);
  const rows = await app.prisma.$queryRaw<DayMethodRow[]>`
    SELECT
      to_char((COALESCE(p."recordedAt", p."paidAt", p."createdAt") AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS d,
      p."method"::text AS method,
      SUM(p."amount") AS amt
    FROM "Payment" p
    INNER JOIN "Order" o ON o."id" = p."orderId"
    WHERE o."outletId" = ${outletId}
      AND o."isActive" = true
      AND o."status"::text IN (${Prisma.join([...REPORT_FINAL_ORDER_STATUSES])})
      AND p."isActive" = true
      AND p."status"::text IN ('paid', 'completed')
      AND NOT p."isTip"
      AND (COALESCE(p."recordedAt", p."paidAt", p."createdAt") AT TIME ZONE ${tz})::date
          BETWEEN ${bounds.dateFrom}::date AND ${bounds.dateTo}::date
    GROUP BY 1, 2
    ORDER BY 1 ASC
  `;

  const byDay = new Map<string, ReturnType<typeof emptyDayRow>>();
  for (const r of rows) {
    if (!byDay.has(r.d)) byDay.set(r.d, emptyDayRow());
    const row = byDay.get(r.d)!;
    const m = r.method as (typeof METHODS)[number];
    const v = Number(r.amt ?? 0);
    if (METHODS.includes(m)) {
      row[m] += v;
    }
    row.total += v;
  }

  const daily = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({
      date,
      ...Object.fromEntries(METHODS.map((k) => [k, round2(v[k])])),
      total: round2(v.total),
    })) as {
      date: string;
      cash: number;
      card: number;
      upi: number;
      wallet: number;
      bnpl: number;
      voucher: number;
      custom: number;
      total: number;
    }[];

  const midFrom = parseISO(`${bounds.dateFrom}T12:00:00`);
  const midTo = parseISO(`${bounds.dateTo}T12:00:00`);
  const inclusiveDays = differenceInCalendarDays(midTo, midFrom) + 1;

  type DayRow = (typeof daily)[number];

  const rollup = (days: DayRow[], keyFn: (date: string) => string) => {
    const m = new Map<string, ReturnType<typeof emptyDayRow>>();
    for (const d of days) {
      const k = keyFn(d.date);
      if (!m.has(k)) m.set(k, emptyDayRow());
      const agg = m.get(k)!;
      for (const method of METHODS) {
        agg[method] += d[method];
      }
      agg.total += d.total;
    }
    return [...m.entries()].map(([period, v]) => ({
      period,
      ...Object.fromEntries(METHODS.map((mk) => [mk, round2(v[mk])])),
      total: round2(v.total),
    })) as {
      period: string;
      cash: number;
      card: number;
      upi: number;
      wallet: number;
      bnpl: number;
      voucher: number;
      custom: number;
      total: number;
    }[];
  };

  const weeklyBreakdown =
    inclusiveDays > 7
      ? rollup(daily, (date) => {
          const p = parseISO(`${date}T12:00:00`);
          const y = getISOWeekYear(p);
          const w = getISOWeek(p);
          return `${y}-W${String(w).padStart(2, "0")}`;
        })
      : [];

  const monthlyBreakdown =
    inclusiveDays > 30
      ? rollup(daily, (date) => date.slice(0, 7))
      : [];

  return { daily, weeklyBreakdown, monthlyBreakdown };
}

export function dailyPaymentsReportToCsv(
  data: Awaited<ReturnType<typeof getDailyPaymentsReport>>,
): string {
  const headers = ["Date", "Cash", "Card", "UPI", "Wallet", "BNPL", "Voucher", "Custom", "Total"];
  const rows = data.daily.map((d) => [
    d.date,
    d.cash,
    d.card,
    d.upi,
    d.wallet,
    d.bnpl,
    d.voucher,
    d.custom,
    d.total,
  ]);
  return reportToCsv(headers, rows);
}

export function* iterateDailyPaymentsCsv(data: Awaited<ReturnType<typeof getDailyPaymentsReport>>) {
  yield csvRow(["Date", "Cash", "Card", "UPI", "Wallet", "BNPL", "Voucher", "Custom", "Total"]);
  for (const d of data.daily) {
    yield csvRow([
      d.date,
      d.cash,
      d.card,
      d.upi,
      d.wallet,
      d.bnpl,
      d.voucher,
      d.custom,
      d.total,
    ]);
  }
}
