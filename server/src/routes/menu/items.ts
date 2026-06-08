import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { ForbiddenError, ValidationError } from "../../utils/errors";
import { attachOutletContext } from "../../middleware/outletContext";
import { requireAnyPermission, requirePermission } from "../../middleware/requirePermission";
import { getBulkImportJobStatus, parseMenuImportCsv, scheduleBulkImportJob } from "../../services/menu-import.service";
import {
  createMenuItem,
  getMenuItemDetail,
  listMenuItemsCached,
  setMenuItemAvailability,
  softDeleteMenuItem,
  updateMenuItem,
  setMenuItemImageFromUpload,
} from "../../services/menu-item.service";
import {
  AvailabilityBodySchema,
  CreateMenuItemBodySchema,
  ListMenuItemsQuerySchema,
  MenuItemIdParamSchema,
  PatchMenuItemBodySchema,
} from "./schemas.js";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

function outletTimezone(request: { outlet?: { timezone: string } }): string {
  const tz = request.outlet?.timezone;
  if (!tz) throw new ForbiddenError("Outlet timezone missing");
  return tz;
}

export const menuItemsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/bulk-import/:jobId",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request, reply) => {
      const jobId = (request.params as { jobId: string }).jobId;
      const status = await getBulkImportJobStatus(fastify, jobId);
      if (!status) return reply.status(404).send({ error: "NotFoundError", message: "Job not found", statusCode: 404 });
      return status;
    },
  );

  fastify.post(
    "/bulk-import",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      if (!request.user.outlet_id) throw new ForbiddenError("Outlet context required");
      let csvText = "";
      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === "file") {
          const buf = await part.toBuffer();
          csvText = buf.toString("utf8");
          break;
        }
      }
      if (!csvText.trim()) {
        throw new ValidationError("CSV file is required");
      }
      const rows = parseMenuImportCsv(csvText.replace(/^\uFEFF/, ""));
      const jobId = randomUUID();
      scheduleBulkImportJob(fastify, {
        jobId,
        outletId: request.user.outlet_id,
        merchantId: request.user.merchant_id,
        actorId: request.user.staff_id,
        rows,
      });
      return { jobId };
    },
  );

  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageMenu")] },
    async (request) => {
      const q = ListMenuItemsQuerySchema.parse(request.query);
      const tz = outletTimezone(request);
      return listMenuItemsCached(fastify, request.user, tz, {
        categoryId: q.categoryId,
        available: q.available,
        q: q.q,
      });
    },
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const body = CreateMenuItemBodySchema.parse(request.body);
      const imageUrl =
        body.imageUrl === "" || body.imageUrl === undefined ? null : (body.imageUrl ?? null);
      return createMenuItem(fastify, request.user, {
        ...body,
        imageUrl,
        variants: body.variants ?? [],
        addonGroupIds: body.addonGroupIds ?? [],
      });
    },
  );

  fastify.patch(
    "/:id/availability",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = MenuItemIdParamSchema.parse(request.params);
      const body = AvailabilityBodySchema.parse(request.body);
      return setMenuItemAvailability(fastify, request.user, id, body.isAvailable);
    },
  );

  fastify.post(
    "/:id/image",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = MenuItemIdParamSchema.parse(request.params);
      const file = await request.file();
      if (!file) {
        throw new ValidationError("Image file is required");
      }
      const buffer = await file.toBuffer();
      return setMenuItemImageFromUpload(fastify, request.user, id, buffer, file.mimetype, file.filename);
    },
  );

  fastify.get(
    "/:id",
    { preHandler: [...authOutlet(fastify), requireAnyPermission("canTakeOrders", "canManageMenu")] },
    async (request) => {
      const { id } = MenuItemIdParamSchema.parse(request.params);
      const tz = outletTimezone(request);
      return getMenuItemDetail(fastify, request.user, id, tz);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = MenuItemIdParamSchema.parse(request.params);
      const body = PatchMenuItemBodySchema.parse(request.body);
      const patch = { ...body } as typeof body;
      if (body.imageUrl !== undefined) {
        (patch as { imageUrl?: string | null }).imageUrl =
          body.imageUrl === "" ? null : body.imageUrl;
      }
      return updateMenuItem(fastify, request.user, id, patch);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = MenuItemIdParamSchema.parse(request.params);
      return softDeleteMenuItem(fastify, request.user, id);
    },
  );
};
