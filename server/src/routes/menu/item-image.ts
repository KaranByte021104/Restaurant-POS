import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import { uploadMenuItemImageBuffer } from "../../services/menu-image.service";
import { ForbiddenError, ValidationError } from "../../utils/errors";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

export const menuItemImageRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/item-image",
    {
      preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")],
    },
    async (request) => {
      const file = await request.file();
      if (!file) {
        throw new ValidationError("Image file is required");
      }
      const buffer = await file.toBuffer();
      if (!request.user.outlet_id) throw new ForbiddenError("Outlet context required");
      const imageUrl = await uploadMenuItemImageBuffer(
        request.user.outlet_id,
        "upload",
        buffer,
        file.mimetype,
        file.filename,
      );
      return { imageUrl };
    },
  );
};
