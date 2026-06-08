import type { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { reportToCsv } from "../../utils/reportExport";
import type { ReportDateRangeBounds } from "../../utils/dateRange";
import { divHalfUp, fromPaise, percentToBasisPoints, toPaise } from "../../utils/money";
import { round2 } from "./report-money.js";
import { REPORT_FINAL_ORDER_STATUSES } from "./report-orders.js";

function isPercentageCommission(type: string | null | undefined): boolean {
  if (!type) return false;
  const t = type.toLowerCase();
  return t.includes("percent") || t === "%" || t === "pct";
}

export async function getStaffCommissionReport(
  app: FastifyInstance,
  outletId: string,
  bounds: ReportDateRangeBounds,
) {
  const staffList = await app.prisma.staff.findMany({
    where: {
      outletId,
      isActive: true,
      commissionType: { not: null },
      commissionValue: { not: null },
    },
    select: {
      id: true,
      fullName: true,
      role: true,
      commissionType: true,
      commissionValue: true,
    },
  });

  const rows: {
    staffId: string;
    staffName: string;
    role: string;
    commissionType: string;
    commissionValue: number;
    totalOrders: number;
    totalSales: number;
    commissionEarned: number;
  }[] = [];

  let totalCommissionPaise = 0n;
  let highest: { name: string; amount: number } | null = null;

  for (const s of staffList) {
    const cv = s.commissionValue!;
    const ct = s.commissionType!;

    const orderWhere: Prisma.OrderWhereInput = {
      outletId,
      isActive: true,
      status: { in: [...REPORT_FINAL_ORDER_STATUSES] },
      staffId: s.id,
      billedAt: { gte: bounds.startUtc, lte: bounds.endUtc, not: null },
    };

    const agg = await app.prisma.order.aggregate({
      where: orderWhere,
      _count: { _all: true },
      _sum: { grandTotal: true },
    });

    const totalOrders = agg._count._all;
    const totalSales = Number(agg._sum.grandTotal ?? 0);
    if (totalOrders === 0 && totalSales === 0) continue;

    let earnedPaise: bigint;
    if (isPercentageCommission(ct)) {
      const salesPaise = toPaise(totalSales);
      const bp = percentToBasisPoints(Number(cv));
      earnedPaise = divHalfUp(salesPaise * bp, 10000n);
    } else {
      earnedPaise = toPaise(Number(cv)) * BigInt(totalOrders);
    }

    const commissionEarned = round2(fromPaise(earnedPaise));
    totalCommissionPaise += earnedPaise;

    rows.push({
      staffId: s.id,
      staffName: s.fullName,
      role: s.role,
      commissionType: ct,
      commissionValue: Number(cv),
      totalOrders,
      totalSales: round2(totalSales),
      commissionEarned,
    });

    if (!highest || commissionEarned > highest.amount) {
      highest = { name: s.fullName, amount: commissionEarned };
    }
  }

  rows.sort((a, b) => b.commissionEarned - a.commissionEarned);

  return {
    byStaff: rows,
    summary: {
      totalCommissionPayout: round2(fromPaise(totalCommissionPaise)),
      highestEarner: highest,
    },
  };
}

export function* iterateStaffCommissionCsv(
  data: Awaited<ReturnType<typeof getStaffCommissionReport>>,
): Generator<string> {
  yield reportToCsv(
    ["Staff Name", "Role", "Commission Type", "Commission Rate/Amount", "Total Orders", "Total Sales", "Commission Earned"],
    data.byStaff.map((r) => [
      r.staffName,
      r.role,
      r.commissionType,
      r.commissionValue,
      r.totalOrders,
      r.totalSales,
      r.commissionEarned,
    ]),
  );
}
