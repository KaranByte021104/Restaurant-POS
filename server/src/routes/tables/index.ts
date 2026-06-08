import type { FastifyInstance, FastifyPluginAsync, JwtUser } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext.js";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission.js";
import { ConflictError, ValidationError } from "../../utils/errors.js";
import {
  bulkCreateTables,
  createTable,
  listTableSections,
  listTablesCached,
  repositionTables,
  softDeleteTable,
  transferTableOrder,
  updateTableConfig,
  updateTableStatus,
} from "../../services/table.service.js";
import {
  BulkCreateTablesBodySchema,
  CreateTableBodySchema,
  PatchTableBodySchema,
  PatchTableStatusBodySchema,
  RepositionBodySchema,
  TableIdParamSchema,
  TransferTableBodySchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

/** Floor plan reads: waiters, menu managers, outlet managers. */
function canViewFloor() {
  return requireAnyPermission("canTakeOrders", "canManageMenu", "canManageOutlets");
}

export const tablesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/sections",
    { preHandler: [...authOutlet(fastify), canViewFloor()] },
    async (request) => listTableSections(fastify, request.user as JwtUser),
  );

  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), canViewFloor()] },
    async (request) => listTablesCached(fastify, request.user as JwtUser),
  );

  fastify.post(
    "/reposition",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const body = RepositionBodySchema.parse(request.body);
      return repositionTables(fastify, request.user as JwtUser, body.positions);
    },
  );

  fastify.post(
    "/bulk-create",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const body = BulkCreateTablesBodySchema.parse(request.body);
      try {
        return await bulkCreateTables(fastify, request.user as JwtUser, body.tables);
      } catch (e: unknown) {
        if (typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "P2002") {
          throw new ConflictError("Duplicate table name in bulk request or outlet.");
        }
        throw e;
      }
    },
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const body = CreateTableBodySchema.parse(request.body);
      return createTable(fastify, request.user as JwtUser, {
        tableName: body.tableName,
        section: body.section,
        capacity: body.capacity,
        posX: body.posX,
        posY: body.posY,
        shape: body.shape,
        sortOrder: body.sortOrder,
      });
    },
  );

  fastify.patch(
    "/:id/status",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageOutlets")] },
    async (request) => {
      const { id } = TableIdParamSchema.parse(request.params);
      const body = PatchTableStatusBodySchema.parse(request.body);
      return updateTableStatus(fastify, request.user as JwtUser, id, body.status);
    },
  );

  fastify.post(
    "/:id/transfer",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageOutlets")] },
    async (request) => {
      const { id } = TableIdParamSchema.parse(request.params);
      const body = TransferTableBodySchema.parse(request.body);
      return transferTableOrder(fastify, request.user as JwtUser, id, body.targetTableId);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = TableIdParamSchema.parse(request.params);
      const body = PatchTableBodySchema.parse(request.body);
      if (Object.keys(body).length === 0) {
        throw new ValidationError("At least one field required");
      }
      return updateTableConfig(fastify, request.user as JwtUser, id, {
        tableName: body.tableName,
        section: body.section,
        capacity: body.capacity,
        posX: body.posX,
        posY: body.posY,
        shape: body.shape,
        sortOrder: body.sortOrder,
      });
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageOutlets")] },
    async (request) => {
      const { id } = TableIdParamSchema.parse(request.params);
      return softDeleteTable(fastify, request.user as JwtUser, id);
    },
  );
};
