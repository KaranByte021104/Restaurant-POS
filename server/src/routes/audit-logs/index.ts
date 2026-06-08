import type { FastifyPluginAsync, JwtUser } from "fastify";
import { requireOwner } from "../../middleware/requireOwner.js";
import { listAuditLogsForOwner } from "../../services/audit-list.service.js";
import { AuditLogListQuerySchema } from "./schemas.js";

export const auditLogRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [fastify.authenticate, requireOwner] },
    async (request) => {
      const q = AuditLogListQuerySchema.parse(request.query);
      return listAuditLogsForOwner(fastify, request.user as JwtUser, q);
    },
  );
};
