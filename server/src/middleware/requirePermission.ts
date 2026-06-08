import type { preHandlerHookHandler } from "fastify";
import { ForbiddenError } from "../utils/errors.js";
import { getPermissionMatrix } from "../services/permission.service";

export function requirePermission(permissionKey: string): preHandlerHookHandler {
  return async (request) => {
    const { merchant_id, role } = request.user;
    const matrix = await getPermissionMatrix(request.server, merchant_id);
    const rolePerms = matrix[role] ?? {};
    const allowed = rolePerms[permissionKey] === true;
    if (!allowed) {
      throw new ForbiddenError(`Missing permission: ${permissionKey}`);
    }
  };
}

/** True if the user has any of the listed permissions (used for read-only lists shared by several flows). */
export function requireAnyPermission(...permissionKeys: string[]): preHandlerHookHandler {
  return async (request) => {
    const { merchant_id, role } = request.user;
    const matrix = await getPermissionMatrix(request.server, merchant_id);
    const rolePerms = matrix[role] ?? {};
    const allowed = permissionKeys.some((k) => rolePerms[k] === true);
    if (!allowed) {
      throw new ForbiddenError(`Missing one of: ${permissionKeys.join(", ")}`);
    }
  };
}
