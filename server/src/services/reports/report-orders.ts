import type { Prisma } from "@prisma/client";
import type { ReportDateRangeBounds } from "../../utils/dateRange";

/** Orders that count as finalized sales in operational reports. */
export const REPORT_FINAL_ORDER_STATUSES = ["billed", "completed"] as const;

export function finalizedSalesOrdersWhere(
  outletId: string,
  bounds: ReportDateRangeBounds,
  dateField: "createdAt" | "billedAt",
): Prisma.OrderWhereInput {
  return {
    outletId,
    isActive: true,
    status: { in: [...REPORT_FINAL_ORDER_STATUSES] },
    [dateField]: { gte: bounds.startUtc, lte: bounds.endUtc },
  };
}
