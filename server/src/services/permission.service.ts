import type { StaffRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { PERMISSION_DEFINITIONS, PERMISSION_KEYS } from "@pos/shared";
import { writeAuditLog } from "./audit.service";
import {
  ALL_STAFF_ROLES,
  assertOwnerKeepsManageSettings,
  buildDefaultPermissionMatrix,
  ensureDefaultRolePermissionsForMerchant,
  reconcilePermissionRow,
} from "./role-permission-defaults.service";

const PERMISSION_CACHE_PREFIX = "permissions";
const ONE_HOUR_SECONDS = 60 * 60;

const PERMISSION_KEY_SET = new Set<string>(PERMISSION_KEYS);

/** Keep legacy middleware keys in sync when Sprint 15 matrix keys are updated. */
function applySprintPermissionToLegacyRow(merged: Record<string, boolean>, key: string, val: boolean) {
  const map: Record<string, string> = {
    can_create_order: "canTakeOrders",
    can_apply_manager_discount: "canApplyDiscountAboveThreshold",
    can_manage_menu: "canManageMenu",
    can_manage_staff: "canManageStaff",
    can_manage_settings: "canManageOutlets",
    can_close_shift: "canCloseShift",
    can_view_reports: "can_view_reports",
    can_view_inventory: "can_view_inventory",
    can_void_order: "can_void_order",
    can_apply_discount: "can_apply_discount",
    can_cancel_order: "can_void_order",
    can_view_customers: "can_view_reports",
  };
  const leg = map[key];
  if (leg) merged[leg] = val;
  if (key === "can_merge_orders" || key === "can_split_orders" || key === "can_transfer_table") {
    merged.canTakeOrders = val;
  }
  if (key === "can_process_payment" || key === "can_process_refund") {
    if (val) merged.canTakeOrders = true;
  }
}

export type PermissionMatrix = Record<string, Record<string, boolean>>;

async function loadRolePermissionRows(app: FastifyInstance, merchantId: string) {
  return app.prisma.rolePermission.findMany({
    where: { merchantId, isActive: true },
    select: { role: true, permissions: true },
  });
}

/** Stored JSON overrides defaults; missing keys inherit current code defaults (e.g. new `can_view_reports`). */
function mergeRolePermissions(role: string, stored: Record<string, boolean>): Record<string, boolean> {
  if (ALL_STAFF_ROLES.includes(role as StaffRole)) {
    return reconcilePermissionRow({ ...buildDefaultPermissionMatrix(role as StaffRole), ...stored });
  }
  return reconcilePermissionRow({ ...stored });
}

function rowsToMatrix(rows: { role: string; permissions: unknown }[]): PermissionMatrix {
  const matrix: PermissionMatrix = {};
  for (const row of rows) {
    const stored = (row.permissions as Record<string, boolean>) ?? {};
    matrix[row.role] = mergeRolePermissions(row.role, stored);
  }
  return matrix;
}

function enrichCachedMatrix(matrix: PermissionMatrix): PermissionMatrix {
  const out: PermissionMatrix = {};
  for (const [role, perms] of Object.entries(matrix)) {
    out[role] = mergeRolePermissions(role, perms ?? {});
  }
  return out;
}

export async function getPermissionMatrix(app: FastifyInstance, merchantId: string): Promise<PermissionMatrix> {
  const cacheKey = `${PERMISSION_CACHE_PREFIX}:${merchantId}`;
  try {
    const cached = await app.redis.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as PermissionMatrix;
      if (Object.keys(parsed).length > 0) return enrichCachedMatrix(parsed);
      await app.redis.del(cacheKey);
    }
  } catch {
    // Redis unavailable: continue with DB fallback.
  }

  let rows = await loadRolePermissionRows(app, merchantId);
  if (rows.length === 0) {
    await ensureDefaultRolePermissionsForMerchant(app.prisma, merchantId);
    await invalidatePermissionMatrix(app, merchantId);
    rows = await loadRolePermissionRows(app, merchantId);
  }

  const matrix = rowsToMatrix(rows);

  try {
    if (Object.keys(matrix).length > 0) {
      await app.redis.set(cacheKey, JSON.stringify(matrix), "EX", ONE_HOUR_SECONDS);
    }
  } catch {
    // Redis unavailable: ignore cache write failures.
  }

  return matrix;
}

export async function invalidatePermissionMatrix(app: FastifyInstance, merchantId: string) {
  try {
    const pattern = `${PERMISSION_CACHE_PREFIX}:${merchantId}*`;
    let cursor = "0";
    do {
      const [next, keys] = await app.redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
      if (keys.length > 0) await app.redis.del(...keys);
      cursor = next;
    } while (cursor !== "0");
  } catch {
    // Redis unavailable: ignore cache invalidation failures.
  }
}

export async function getPermissionsSettingsPayload(app: FastifyInstance, merchantId: string) {
  const full = await getPermissionMatrix(app, merchantId);
  /** Full merged row (legacy + sprint keys). Client `usePermission` still checks `canTakeOrders`, `canManageMenu`, etc. */
  const matrix: Record<string, Record<string, boolean>> = {};
  for (const role of ALL_STAFF_ROLES) {
    matrix[role] = { ...(full[role] ?? {}) };
  }
  return {
    matrix,
    permissionDefinitions: PERMISSION_DEFINITIONS,
  };
}

export async function patchPermissionsMatrixPartial(
  app: FastifyInstance,
  merchantId: string,
  staffId: string | null,
  body: Record<string, Record<string, boolean>>,
) {
  const changes: Array<{ role: string; key: string; before: boolean; after: boolean }> = [];

  await app.prisma.$transaction(async (tx) => {
    for (const [role, patch] of Object.entries(body)) {
      if (!ALL_STAFF_ROLES.includes(role as StaffRole)) continue;
      if (!patch || typeof patch !== "object") continue;

      const row = await tx.rolePermission.findUnique({
        where: { merchantId_role: { merchantId, role: role as StaffRole } },
      });
      const stored = (row?.permissions as Record<string, boolean>) ?? {};
      const merged = mergeRolePermissions(role, { ...stored });

      for (const [key, val] of Object.entries(patch)) {
        if (!PERMISSION_KEY_SET.has(key)) continue;
        if (typeof val !== "boolean") continue;
        const before = merged[key] === true;
        if (before === val) continue;
        merged[key] = val;
        applySprintPermissionToLegacyRow(merged, key, val);
        changes.push({ role, key, before, after: val });
      }

      const finalRow = reconcilePermissionRow(merged);

      if (role === "owner") {
        assertOwnerKeepsManageSettings(finalRow);
      }

      await tx.rolePermission.upsert({
        where: { merchantId_role: { merchantId, role: role as StaffRole } },
        update: { permissions: finalRow },
        create: {
          merchantId,
          role: role as StaffRole,
          permissions: finalRow,
        },
      });
    }
  });

  await invalidatePermissionMatrix(app, merchantId);

  if (changes.length > 0) {
    await writeAuditLog(app, {
      merchantId,
      actorId: staffId,
      module: "settings",
      action: "permissions_matrix_updated",
      entityId: merchantId,
      metadata: { changes },
    });
  }

  return getPermissionsSettingsPayload(app, merchantId);
}
