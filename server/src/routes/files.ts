import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyPluginAsync } from "fastify";
import { NotFoundError } from "../utils/errors.js";
import {
  assertSafeMenuItemFilename,
  contentTypeForFilename,
  menuItemImageDir,
} from "../services/menu-image.service";

export const publicFileRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Params: { filename: string } }>(
    "/files/menu-items/:filename",
    async (request, reply) => {
      const filename = assertSafeMenuItemFilename(request.params.filename);
      const fp = join(menuItemImageDir(), filename);
      try {
        await access(fp);
      } catch {
        throw new NotFoundError("File not found");
      }
      reply.type(contentTypeForFilename(filename));
      return reply.send(createReadStream(fp));
    },
  );
};
