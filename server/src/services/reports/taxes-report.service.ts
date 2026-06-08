import type { FastifyInstance } from "fastify";
import { computeBillBreakdown } from "../billingService.js";
import { csvRow, reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { finalizedSalesOrdersWhere } from "./report-orders.js";
import { round2 } from "./report-money.js";

type SlabAgg = {
  rate: number;
  slabLabel: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalTax: number;
};

function parseRateFromSlabLabel(label: string): number {
  const m = label.match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : 0;
}

function mergeSlab(into: Map<string, SlabAgg>, label: string, row: SlabAgg) {
  const cur = into.get(label) ?? {
    rate: parseRateFromSlabLabel(label),
    slabLabel: label,
    taxableAmount: 0,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: 0,
    cessAmount: 0,
    totalTax: 0,
  };
  cur.taxableAmount += row.taxableAmount;
  cur.cgstAmount += row.cgstAmount;
  cur.sgstAmount += row.sgstAmount;
  cur.igstAmount += row.igstAmount;
  cur.cessAmount += row.cessAmount;
  cur.totalTax += row.totalTax;
  into.set(label, cur);
}

function dayKey(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export async function getTaxesReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const tz = assertSafeIanaTimeZone(timezone);
  const where = finalizedSalesOrdersWhere(outletId, bounds, "billedAt");
  const orders = await app.prisma.order.findMany({
    where,
    select: { id: true, billedAt: true },
    orderBy: { billedAt: "asc" },
  });

  const overall = new Map<string, SlabAgg>();
  const byDayMap = new Map<string, Map<string, SlabAgg>>();

  const chunk = 40;
  for (let i = 0; i < orders.length; i += chunk) {
    const slice = orders.slice(i, i + chunk);
    await Promise.all(
      slice.map(async (o) => {
        if (!o.billedAt) return;
        const breakdown = await computeBillBreakdown(app, {
          orderId: o.id,
          outletId,
        });
        const dk = dayKey(o.billedAt, tz);
        if (!byDayMap.has(dk)) byDayMap.set(dk, new Map());
        const daySlabs = byDayMap.get(dk)!;
        for (const slab of breakdown.gstSlabSummary) {
          const row: SlabAgg = {
            rate: parseRateFromSlabLabel(slab.slabLabel),
            slabLabel: slab.slabLabel,
            taxableAmount: slab.taxableAmount,
            cgstAmount: slab.cgst,
            sgstAmount: slab.sgst,
            igstAmount: slab.igst,
            cessAmount: slab.cess,
            totalTax: slab.cgst + slab.sgst + slab.igst + slab.cess,
          };
          mergeSlab(overall, slab.slabLabel, row);
          mergeSlab(daySlabs, slab.slabLabel, row);
        }
      }),
    );
  }

  const roundSlab = (s: SlabAgg) => ({
    rate: s.rate,
    slabLabel: s.slabLabel,
    taxableAmount: round2(s.taxableAmount),
    cgstAmount: round2(s.cgstAmount),
    sgstAmount: round2(s.sgstAmount),
    igstAmount: round2(s.igstAmount),
    cessAmount: round2(s.cessAmount),
    totalTax: round2(s.totalTax),
  });

  const byRate = [...overall.values()].map(roundSlab).sort((a, b) => a.rate - b.rate);

  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalTax = 0;
  for (const s of byRate) {
    totalCgst += s.cgstAmount;
    totalSgst += s.sgstAmount;
    totalIgst += s.igstAmount;
    totalTax += s.totalTax;
  }

  const byDay = [...byDayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, m]) => {
      const slabs = [...m.values()].map(roundSlab);
      let dCgst = 0;
      let dSgst = 0;
      let dIgst = 0;
      let dTax = 0;
      for (const s of slabs) {
        dCgst += s.cgstAmount;
        dSgst += s.sgstAmount;
        dIgst += s.igstAmount;
        dTax += s.totalTax;
      }
      return {
        date,
        summary: {
          totalCgst: round2(dCgst),
          totalSgst: round2(dSgst),
          totalIgst: round2(dIgst),
          totalTax: round2(dTax),
        },
        byRate: slabs.sort((a, b) => a.rate - b.rate),
      };
    });

  return {
    summary: {
      totalCgst: round2(totalCgst),
      totalSgst: round2(totalSgst),
      totalIgst: round2(totalIgst),
      totalTax: round2(totalTax),
    },
    byRate,
    byDay,
  };
}

export function taxesReportToCsv(data: Awaited<ReturnType<typeof getTaxesReport>>): string {
  const headers = ["Date", "GST Rate", "Taxable Amount", "CGST", "SGST", "IGST", "Total Tax"];
  const rows: unknown[][] = [];
  for (const d of data.byDay) {
    for (const r of d.byRate) {
      rows.push([
        d.date,
        `${r.rate}%`,
        r.taxableAmount,
        r.cgstAmount,
        r.sgstAmount,
        r.igstAmount,
        round2(r.totalTax),
      ]);
    }
  }
  return reportToCsv(headers, rows);
}

export function* iterateTaxesCsv(data: Awaited<ReturnType<typeof getTaxesReport>>) {
  yield csvRow(["Date", "GST Rate", "Taxable Amount", "CGST", "SGST", "IGST", "Total Tax"]);
  for (const d of data.byDay) {
    for (const r of d.byRate) {
      yield csvRow([
        d.date,
        `${r.rate}%`,
        r.taxableAmount,
        r.cgstAmount,
        r.sgstAmount,
        r.igstAmount,
        round2(r.totalTax),
      ]);
    }
  }
}
