import { Readable } from "node:stream";
import type { FastifyInstance, FastifyPluginAsync, FastifyRequest, JwtUser } from "fastify";
import { z } from "zod";
import { attachOutletContext } from "../middleware/outletContext.js";
import { requireOwnerRole } from "../middleware/requireOwner.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { ForbiddenError } from "../utils/errors.js";
import { parseReportDateRange } from "../utils/dateRange.js";
import { getDailySalesReport, iterateDailySalesCsv } from "../services/reports/daily-sales-report.service";
import {
  listPaymentReceivedReport,
  iteratePaymentReceivedCsv,
} from "../services/reports/payment-received-report.service";
import {
  getDailyPaymentsReport,
  iterateDailyPaymentsCsv,
} from "../services/reports/daily-payments-report.service";
import {
  getProductWiseReport,
  iterateProductWiseCsv,
  parseProductWiseSort,
} from "../services/reports/product-wise-report.service";
import { getTaxesReport, iterateTaxesCsv } from "../services/reports/taxes-report.service";
import {
  listInvoicesReport,
  iterateInvoiceReportCsv,
  parseInvoicesQueryFilters,
} from "../services/reports/invoices-report.service";
import { listShiftReport, iterateShiftReportCsv } from "../services/reports/shift-report.service";
import { getExpensesReport, iterateExpensesFullCsv } from "../services/reports/expenses-report.service";
import { getStaffTipsReport, iterateStaffTipsCsv } from "../services/reports/staff-tips-report.service";
import {
  getStaffCommissionReport,
  iterateStaffCommissionCsv,
} from "../services/reports/staff-commission-report.service";
import { getWasteReport, iterateWasteReportCsv } from "../services/reports/waste-report.service";
import {
  getRecipeCostingPeriodReport,
  iterateRecipeCostingPeriodCsv,
} from "../services/reports/recipe-costing-report.service";
import { getCustomersReport, iterateCustomersReportCsv } from "../services/reports/customers-report.service";
import { getMultiOutletReport, iterateMultiOutletCsv } from "../services/reports/multi-outlet-report.service";
import { outletScopedRateLimitKey } from "../utils/rate-limit-keys.js";

const reportRateLimit = {
  config: {
    rateLimit: {
      max: 30,
      timeWindow: 60_000,
      keyGenerator: (request: FastifyRequest) => outletScopedRateLimitKey(request, "reports"),
    },
  },
} as const;

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

function requireOutletForReports(request: { outlet?: { timezone: string } }) {
  if (!request.outlet?.timezone) {
    throw new ForbiddenError("Outlet context required for reports");
  }
  return request.outlet;
}

const DateRangeQuery = z.object({
  dateFrom: z.string(),
  dateTo: z.string(),
  export: z.enum(["csv"]).optional(),
});

const PaginatedQuery = DateRangeQuery.extend({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

const ProductWiseQuery = DateRangeQuery.extend({
  sortBy: z.string().optional(),
});

const InvoicesQuery = PaginatedQuery.extend({
  serviceMode: z.string().optional(),
  paymentMode: z.string().optional(),
  staffId: z.string().optional(),
  minAmount: z.string().optional(),
  maxAmount: z.string().optional(),
});

const ShiftQuery = PaginatedQuery.extend({
  registerId: z.string().optional(),
  staffId: z.string().optional(),
}).extend({
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

const StaffTipsQuery = DateRangeQuery.extend({
  staffId: z.string().optional(),
});

export const reportsRoutes: FastifyPluginAsync = async (fastify) => {
  const pre = [...authOutlet(fastify), requirePermission("can_view_reports")];

  fastify.get("/daily-sales", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getDailySalesReport(fastify, outletId, outlet.timezone, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="daily-sales.csv"');
      return reply.send(Readable.from(iterateDailySalesCsv(data)));
    }
    return data;
  });

  fastify.get("/payment-received", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = PaginatedQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="payment-received.csv"');
      return reply.send(
        Readable.from(iteratePaymentReceivedCsv(fastify, outletId, outlet.timezone, bounds)),
      );
    }
    return listPaymentReceivedReport(fastify, outletId, outlet.timezone, bounds, page, pageSize);
  });

  fastify.get("/daily-payments", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getDailyPaymentsReport(fastify, outletId, outlet.timezone, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="daily-payments.csv"');
      return reply.send(Readable.from(iterateDailyPaymentsCsv(data)));
    }
    return data;
  });

  fastify.get("/product-wise", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = ProductWiseQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const sortBy = parseProductWiseSort(q.sortBy);
    const data = await getProductWiseReport(fastify, outletId, bounds, sortBy);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="product-wise.csv"');
      return reply.send(Readable.from(iterateProductWiseCsv(data)));
    }
    return data;
  });

  fastify.get("/taxes", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getTaxesReport(fastify, outletId, outlet.timezone, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="taxes.csv"');
      return reply.send(Readable.from(iterateTaxesCsv(data)));
    }
    return data;
  });

  fastify.get("/invoices", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = InvoicesQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const filters = parseInvoicesQueryFilters({
      serviceMode: q.serviceMode,
      paymentMode: q.paymentMode,
      staffId: q.staffId,
      minAmount: q.minAmount,
      maxAmount: q.maxAmount,
    });
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="invoices.csv"');
      return reply.send(
        Readable.from(iterateInvoiceReportCsv(fastify, outletId, bounds, filters)),
      );
    }
    return listInvoicesReport(fastify, outletId, bounds, filters, page, pageSize);
  });

  fastify.get("/shift", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = ShiftQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const filters = { registerId: q.registerId, staffId: q.staffId };
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="shifts.csv"');
      return reply.send(
        Readable.from(iterateShiftReportCsv(fastify, outletId, bounds, filters)),
      );
    }
    return listShiftReport(fastify, outletId, bounds, filters, page, pageSize);
  });

  fastify.get("/expenses", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="expenses.csv"');
      return reply.send(Readable.from(iterateExpensesFullCsv(fastify, outletId, bounds)));
    }
    return getExpensesReport(fastify, outletId, outlet.timezone, bounds);
  });

  fastify.get("/staff-tips", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = StaffTipsQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getStaffTipsReport(fastify, outletId, outlet.timezone, bounds, q.staffId);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="staff-tips.csv"');
      return reply.send(Readable.from(iterateStaffTipsCsv(data)));
    }
    return data;
  });

  fastify.get("/staff-commission", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getStaffCommissionReport(fastify, outletId, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="staff-commission.csv"');
      return reply.send(Readable.from(iterateStaffCommissionCsv(data)));
    }
    return data;
  });

  fastify.get("/waste", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getWasteReport(fastify, outletId, outlet.timezone, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="waste.csv"');
      return reply.send(Readable.from(iterateWasteReportCsv(data)));
    }
    return data;
  });

  fastify.get("/recipe-costing", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getRecipeCostingPeriodReport(fastify, outletId, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="recipe-costing.csv"');
      return reply.send(Readable.from(iterateRecipeCostingPeriodCsv(data)));
    }
    return data;
  });

  fastify.get("/customers", { ...reportRateLimit, preHandler: pre }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user!;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const outletId = requireOutletId(user);
    const data = await getCustomersReport(fastify, outletId, outlet.timezone, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="customers.csv"');
      return reply.send(Readable.from(iterateCustomersReportCsv(data)));
    }
    return data;
  });

  const preMulti = [...authOutlet(fastify), requirePermission("can_view_reports"), requireOwnerRole()];
  fastify.get("/multi-outlet", { ...reportRateLimit, preHandler: preMulti }, async (request, reply) => {
    const outlet = requireOutletForReports(request);
    const user = request.user as JwtUser;
    const q = DateRangeQuery.parse(request.query);
    const bounds = parseReportDateRange(q.dateFrom, q.dateTo, outlet.timezone);
    const data = await getMultiOutletReport(fastify, user.merchant_id, outlet.timezone, bounds);
    if (q.export === "csv" || String(request.headers.accept ?? "").includes("text/csv")) {
      reply.header("Content-Type", "text/csv; charset=utf-8");
      reply.header("Content-Disposition", 'attachment; filename="multi-outlet.csv"');
      return reply.send(Readable.from(iterateMultiOutletCsv(data)));
    }
    return data;
  });
};
