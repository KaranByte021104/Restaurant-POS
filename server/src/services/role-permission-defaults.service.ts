import type { PrismaClient, StaffRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { PERMISSION_KEYS, type PermissionKey } from "@pos/shared";
import { ValidationError } from "../utils/errors.js";

/** Roles that receive `buildDefaultPermissionMatrix` merges (DB JSON may omit newer keys). */
export const ALL_STAFF_ROLES: StaffRole[] = ["owner", "manager", "cashier", "waiter", "kitchen_staff"];

/** Legacy + Sprint 15 canonical keys (matrix merges use this shape). */
export function buildDefaultPermissionMatrix(role: StaffRole): Record<string, boolean> {
  const base = {
    canManageOutlets: false,
    can_view_inventory: false,
    canManageStaff: false,
    canManageMenu: false,
    canApplyDiscountAboveThreshold: false,
    can_apply_discount: false,
    canViewMultiOutletReports: false,
    can_view_reports: false,
    canOpenShift: false,
    canCloseShift: false,
    canTakeOrders: false,
    canManageKitchen: false,
    can_void_order: false,
  };

  let legacy: Record<string, boolean>;
  if (role === "owner") {
    legacy = {
      ...base,
      canManageOutlets: true,
      can_view_inventory: true,
      canManageStaff: true,
      canManageMenu: true,
      canApplyDiscountAboveThreshold: true,
      can_apply_discount: true,
      canViewMultiOutletReports: true,
      can_view_reports: true,
      canOpenShift: true,
      canCloseShift: true,
      canTakeOrders: true,
      canManageKitchen: true,
      can_void_order: true,
    };
  } else if (role === "manager") {
    legacy = {
      ...base,
      canManageOutlets: true,
      can_view_inventory: true,
      canManageStaff: true,
      canManageMenu: true,
      canApplyDiscountAboveThreshold: true,
      can_apply_discount: true,
      can_view_reports: true,
      canOpenShift: true,
      canCloseShift: true,
      canTakeOrders: true,
      canManageKitchen: true,
      can_void_order: true,
    };
  } else if (role === "cashier") {
    legacy = {
      ...base,
      canOpenShift: true,
      canCloseShift: true,
      canTakeOrders: true,
      can_apply_discount: true,
      can_void_order: true,
    };
  } else if (role === "waiter") {
    legacy = { ...base, canTakeOrders: true, can_apply_discount: true, can_void_order: true };
  } else {
    legacy = { ...base, canManageKitchen: true };
  }

  return reconcilePermissionRow({ ...legacy });
}

/** Recompute canonical sprint keys from the current legacy + stored row. */
export function reconcilePermissionRow(merged: Record<string, boolean>): Record<string, boolean> {
  return { ...merged, ...sprintPermissionAliases(merged) };
}

/** Sprint 15 matrix keys — derived from legacy flags so middleware keeps working. */
export function sprintPermissionAliases(p: Record<string, boolean>): Record<PermissionKey, boolean> {
  const canTake = p.canTakeOrders === true;
  const manageOutlets = p.canManageOutlets === true;
  return {
    can_create_order: canTake,
    can_void_order: p.can_void_order === true,
    can_apply_discount: p.can_apply_discount === true,
    can_apply_manager_discount: p.canApplyDiscountAboveThreshold === true,
    can_process_payment: canTake || p.canCloseShift === true,
    can_process_refund: canTake || manageOutlets,
    can_view_reports: p.can_view_reports === true,
    can_view_inventory: p.can_view_inventory === true,
    can_manage_menu: p.canManageMenu === true,
    can_manage_staff: p.canManageStaff === true,
    can_manage_settings: manageOutlets,
    can_close_shift: p.canCloseShift === true,
    can_transfer_table: canTake,
    can_merge_orders: canTake,
    can_split_orders: canTake,
    can_cancel_order: p.can_void_order === true,
    can_view_customers: p.can_view_reports === true,
    can_manage_customers: p.can_manage_customers === true,
    /** Outlet admins manage bookings; staff who can take orders use reservation APIs from the floor plan. */
    can_manage_reservations:
      p.can_manage_reservations === true || manageOutlets || canTake,
  };
}

export function assertOwnerKeepsManageSettings(matrix: Record<string, boolean>): void {
  if (matrix.can_manage_settings === false) {
    throw new ValidationError("Owner access to settings cannot be revoked (can_manage_settings).");
  }
}

/** Ensures all five role rows exist with default permissions. Upsert uses `update: {}` so
 * existing custom matrices from Settings are never overwritten.
 */
export async function ensureDefaultRolePermissionsForMerchant(
  prisma: PrismaClient,
  merchantId: string,
): Promise<void> {
  for (const role of ALL_STAFF_ROLES) {
    await prisma.rolePermission.upsert({
      where: { merchantId_role: { merchantId, role } },
      update: {},
      create: {
        merchantId,
        role,
        permissions: buildDefaultPermissionMatrix(role),
      },
    });
  }
}

export async function ensureDefaultRolePermissions(app: FastifyInstance, merchantId: string): Promise<void> {
  await ensureDefaultRolePermissionsForMerchant(app.prisma, merchantId);
}

/** Filter merged matrix to Sprint 15 keys for API responses. */
export function matrixToSprintShape(matrix: Record<string, boolean>): Record<PermissionKey, boolean> {
  const out = {} as Record<PermissionKey, boolean>;
  for (const k of PERMISSION_KEYS) {
    out[k] = matrix[k] === true;
  }
  return out;
}
