import { formatInTimeZone } from "date-fns-tz";
import type { FastifyInstance } from "fastify";
import { reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { assertSafeIanaTimeZone } from "../../utils/dateRange";
import { round2 } from "./report-money.js";

async function resolveUnitCost(
  app: FastifyInstance,
  outletId: string,
  inventoryItemId: string,
  batchId: string | null,
): Promise<number> {
  if (batchId) {
    const b = await app.prisma.inventoryBatch.findFirst({
      where: { id: batchId, isActive: true },
      select: { unitCost: true },
    });
    if (b) return Number(b.unitCost);
  }
  const latest = await app.prisma.inventoryBatch.findFirst({
    where: { outletId, inventoryItemId, isActive: true },
    orderBy: { receivedAt: "desc" },
    select: { unitCost: true },
  });
  return latest ? Number(latest.unitCost) : 0;
}

export async function getWasteReport(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
  bounds: ReportDateRangeBounds,
) {
  const tz = assertSafeIanaTimeZone(timezone);

  const movements = await app.prisma.stockMovement.findMany({
    where: {
      outletId,
      isActive: true,
      movementType: "wastage",
      createdAt: { gte: bounds.startUtc, lte: bounds.endUtc },
    },
    include: {
      inventoryItem: { select: { id: true, name: true, unit: true } },
      staff: { select: { fullName: true } },
    },
  });

  type Enriched = {
    id: string;
    createdAt: Date;
    itemId: string;
    itemName: string;
    unit: string;
    qtyAbs: number;
    value: number;
    reasonNorm: string;
    reasonDisplay: string;
    staffName: string | null;
  };

  const enriched: Enriched[] = [];
  for (const m of movements) {
    const qtyAbs = Math.abs(Number(m.quantity));
    const unitCost = await resolveUnitCost(app, outletId, m.inventoryItemId, m.inventoryBatchId);
    const value = round2(qtyAbs * unitCost);
    const rawReason = (m.reason ?? "").trim();
    const reasonNorm = rawReason ? rawReason.toLowerCase() : "(no reason)";
    enriched.push({
      id: m.id,
      createdAt: m.createdAt,
      itemId: m.inventoryItemId,
      itemName: m.inventoryItem.name,
      unit: m.inventoryItem.unit,
      qtyAbs,
      value,
      reasonNorm,
      reasonDisplay: rawReason || "(no reason)",
      staffName: m.staff?.fullName ?? null,
    });
  }

  const byItemMap = new Map<
    string,
    {
      inventoryItemId: string;
      itemName: string;
      unit: string;
      totalWasted: number;
      wastedValue: number;
      wastageCount: number;
    }
  >();

  for (const e of enriched) {
    const cur = byItemMap.get(e.itemId) ?? {
      inventoryItemId: e.itemId,
      itemName: e.itemName,
      unit: e.unit,
      totalWasted: 0,
      wastedValue: 0,
      wastageCount: 0,
    };
    cur.totalWasted = round2(cur.totalWasted + e.qtyAbs);
    cur.wastedValue = round2(cur.wastedValue + e.value);
    cur.wastageCount += 1;
    byItemMap.set(e.itemId, cur);
  }

  const byItem = [...byItemMap.values()].sort((a, b) => b.wastedValue - a.wastedValue);

  const reasonFreq = new Map<string, { reason: string; count: number }>();
  for (const e of enriched) {
    const prev = reasonFreq.get(e.reasonNorm) ?? { reason: e.reasonDisplay, count: 0 };
    prev.count += 1;
    reasonFreq.set(e.reasonNorm, prev);
  }
  const byReason = [...reasonFreq.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
    .map((r) => ({ reason: r.reason, count: r.count }));

  const byDayMap = new Map<string, { qty: number; val: number }>();
  for (const e of enriched) {
    const d = formatInTimeZone(e.createdAt, tz, "yyyy-MM-dd");
    const cur = byDayMap.get(d) ?? { qty: 0, val: 0 };
    cur.qty = round2(cur.qty + e.qtyAbs);
    cur.val = round2(cur.val + e.value);
    byDayMap.set(d, cur);
  }
  const byDay = [...byDayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({
      date,
      totalQuantity: v.qty,
      totalValue: v.val,
    }));

  const totalWastedValue = round2(enriched.reduce((s, e) => s + e.value, 0));
  const totalWastedItems = byItemMap.size;
  let worstDay: { date: string; value: number } | null = null;
  for (const d of byDay) {
    if (!worstDay || d.totalValue > worstDay.value) worstDay = { date: d.date, value: d.totalValue };
  }
  if (worstDay && worstDay.value <= 0) worstDay = null;

  return {
    byItem,
    byReason,
    byDay,
    movements: enriched,
    summary: {
      totalWastedValue,
      totalWastedItems,
      worstDay,
    },
  };
}

export function* iterateWasteReportCsv(
  data: Awaited<ReturnType<typeof getWasteReport>>,
): Generator<string> {
  yield reportToCsv(
    ["Date", "Item Name", "Unit", "Quantity Wasted", "Estimated Value", "Reason", "Recorded By"],
    data.movements.map((m) => [
      m.createdAt.toISOString().slice(0, 10),
      m.itemName,
      m.unit,
      m.qtyAbs,
      m.value,
      m.reasonDisplay,
      m.staffName ?? "",
    ]),
  );
}
