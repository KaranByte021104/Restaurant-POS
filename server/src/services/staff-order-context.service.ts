import type { FastifyInstance, JwtUser } from "fastify";
import { ForbiddenError } from "../utils/errors.js";
import { ensureOwnerStaffForOutlet } from "./owner-staff.service";

export async function resolveStaffId(app: FastifyInstance, user: JwtUser): Promise<string> {
  if (user.staff_id) return user.staff_id;
  if (user.role === "owner" && user.outlet_id) {
    const row = await ensureOwnerStaffForOutlet(app.prisma, user.merchant_id, user.outlet_id);
    return row.id;
  }
  throw new ForbiddenError("Staff context is required to manage orders.");
}
