import { Readable } from "node:stream";
import type { FastifyInstance, FastifyPluginAsync, JwtUser } from "fastify";
import { z } from "zod";
import { attachOutletContext } from "../middleware/outletContext.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { ForbiddenError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { outletLocalTodayIso, parseReportDateRange } from "../utils/dateRange.js";
import { iterateInvoiceReportCsv, parseInvoicesQueryFilters } from "../services/reports/invoices-report.service";
import { listReceipts } from "../services/receipts.service";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

const ReceiptsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  billNumber: z.string().optional(),
  channelMode: z.string().optional(),
  paymentMode: z.string().optional(),
  export: z.enum(["csv"]).optional(),
});

export const receiptsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canTakeOrders")] },
    async (request, reply) => {
      const q = ReceiptsQuerySchema.parse(request.query);
      const user = request.user as JwtUser;
      const wantsCsv =
        q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv");

      if (wantsCsv) {
        const outletId = requireOutletId(user);
        const outlet = request.outlet;
        if (!outlet?.timezone) {
          throw new ForbiddenError("Outlet context required for CSV export");
        }
        const df = (q.dateFrom ?? "").trim() || outletLocalTodayIso(outlet.timezone);
        const dt = (q.dateTo ?? "").trim() || (q.dateFrom ?? "").trim() || outletLocalTodayIso(outlet.timezone);
        const bounds = parseReportDateRange(df, dt, outlet.timezone);
        const filters = parseInvoicesQueryFilters({
          channelMode: q.channelMode,
          paymentMode: q.paymentMode,
          billNumber: q.billNumber,
        });
        reply.header("Content-Type", "text/csv; charset=utf-8");
        reply.header("Content-Disposition", 'attachment; filename="receipts.csv"');
        const stream = Readable.from(iterateInvoiceReportCsv(fastify, outletId, bounds, filters));
        return reply.send(stream);
      }

      return listReceipts(
        fastify,
        user,
        {
          page: q.page,
          pageSize: q.pageSize,
          dateFrom: q.dateFrom ?? null,
          dateTo: q.dateTo ?? null,
          billNumber: q.billNumber ?? null,
          channelMode: q.channelMode ?? null,
          paymentMode: q.paymentMode ?? null,
        },
        request.outlet?.timezone ?? null,
      );
    },
  );
};
