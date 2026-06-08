import type { JwtUser } from "fastify";
import { ForbiddenError } from "./errors.js";

export function requireOutletId(user: JwtUser): string {
  if (!user.outlet_id) {
    throw new ForbiddenError("Outlet context required");
  }
  return user.outlet_id;
}
