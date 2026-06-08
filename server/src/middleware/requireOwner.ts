import type { FastifyReply, FastifyRequest, JwtUser } from "fastify";
import { ForbiddenError } from "../utils/errors.js";
import { assertNotKitchenOnlyToken } from "./outletContext.js";

export async function requireOwner(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  assertNotKitchenOnlyToken(request);
  const user = request.user as JwtUser | undefined;
  if (user?.role !== "owner") {
    throw new ForbiddenError("Owner access only");
  }
}

/** JWT `role` must be `owner` (merchant account). For route `preHandler` arrays. */
export function requireOwnerRole() {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    assertNotKitchenOnlyToken(request);
    const user = request.user as JwtUser | undefined;
    if (user?.role !== "owner") {
      throw new ForbiddenError("Owner access only");
    }
  };
}
