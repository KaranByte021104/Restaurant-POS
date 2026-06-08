import type { FastifyPluginAsync, JwtUser } from "fastify";
import { z } from "zod";
import {
  getOwnerDashboardActivity,
  getOwnerDashboardChart,
  getOwnerDashboardOutletsStatus,
  getOwnerDashboardOverview,
  getOwnerDashboardSummary,
  getOwnerDashboardTopProducts,
} from "../../services/owner-dashboard.service.js";

const periodSchema = z.enum(["today", "yesterday", "this_month", "last_month"]);

export const ownerDashboardRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/overview", async (request) => {
    const user = request.user as JwtUser;
    return getOwnerDashboardOverview(fastify, user.merchant_id);
  });

  fastify.get("/summary", async (request) => {
    const user = request.user as JwtUser;
    const q = request.query as Record<string, unknown>;
    const period = periodSchema.safeParse(q.period);
    if (!period.success) {
      throw fastify.httpErrors.badRequest(
        "Invalid period. Use today, yesterday, this_month, or last_month.",
      );
    }
    return getOwnerDashboardSummary(fastify, user.merchant_id, period.data);
  });

  fastify.get("/chart", async (request) => {
    const user = request.user as JwtUser;
    return getOwnerDashboardChart(fastify, user.merchant_id);
  });

  fastify.get("/top-products", async (request) => {
    const user = request.user as JwtUser;
    return getOwnerDashboardTopProducts(fastify, user.merchant_id);
  });

  fastify.get("/activity", async (request) => {
    const user = request.user as JwtUser;
    return getOwnerDashboardActivity(fastify, user.merchant_id);
  });

  fastify.get("/outlets-status", async (request) => {
    const user = request.user as JwtUser;
    return getOwnerDashboardOutletsStatus(fastify, user.merchant_id);
  });
};
