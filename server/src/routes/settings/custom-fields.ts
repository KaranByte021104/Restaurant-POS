import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { OutletCustomFieldType } from "@prisma/client";
import { attachOutletContext } from "../../middleware/outletContext";
import { requirePermission } from "../../middleware/requirePermission";
import {
  createOutletCustomField,
  listOutletCustomFields,
  softDeleteOutletCustomField,
  updateOutletCustomField,
} from "../../services/outlet-custom-fields.service";

function authOutlet(fastify: FastifyInstance) {
  return [fastify.authenticate, attachOutletContext];
}

const FieldIdParamSchema = z.object({
  id: z.string().uuid(),
});

const AppliesToSchema = z.enum(["all", "dine_in", "takeaway", "delivery"]);

const PostCustomFieldBodySchema = z.object({
  fieldName: z.string().min(1),
  fieldType: z.nativeEnum(OutletCustomFieldType),
  options: z.array(z.union([z.string(), z.number()])).optional(),
  isRequired: z.boolean(),
  appliesTo: AppliesToSchema,
});

const PatchCustomFieldBodySchema = PostCustomFieldBodySchema.partial();

export const customFieldSettingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => listOutletCustomFields(fastify, request.user),
  );

  fastify.post(
    "/",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const body = PostCustomFieldBodySchema.parse(request.body);
      return createOutletCustomField(fastify, request.user, body);
    },
  );

  fastify.patch(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = FieldIdParamSchema.parse(request.params);
      const body = PatchCustomFieldBodySchema.parse(request.body);
      return updateOutletCustomField(fastify, request.user, id, body);
    },
  );

  fastify.delete(
    "/:id",
    { preHandler: [...authOutlet(fastify), requirePermission("canManageMenu")] },
    async (request) => {
      const { id } = FieldIdParamSchema.parse(request.params);
      return softDeleteOutletCustomField(fastify, request.user, id);
    },
  );
};
