import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, NotFoundError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service";
import { invalidateMenuCaches } from "./menu-cache.service";
import { emitMenuUpdated } from "./menu-socket.service";

function mapSelection(selectionType: "single" | "multiple", minSel?: number, maxSel?: number) {
  if (selectionType === "single") {
    return { minSelect: minSel ?? 0, maxSelect: maxSel ?? 1, selectionType: "single" as const };
  }
  return { minSelect: minSel ?? 0, maxSelect: maxSel ?? 99, selectionType: "multiple" as const };
}

export async function listAddonGroups(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);

  const groups = await app.prisma.addonGroup.findMany({
    where: { outletId, isActive: true },
    orderBy: [{ name: "asc" }],
    include: {
      options: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
    },
  });

  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    selectionType: g.selectionType,
    minSelections: g.minSelect,
    maxSelections: g.maxSelect,
    isRequired: g.isRequired,
    isActive: g.isActive,
    items: g.options.map((o) => ({
      id: o.id,
      name: o.name,
      price: Number(o.price),
      sortOrder: o.sortOrder,
      isActive: o.isActive,
    })),
  }));
}

export async function createAddonGroup(
  app: FastifyInstance,
  user: JwtUser,
  input: {
    name: string;
    selectionType: "single" | "multiple";
    minSelections?: number;
    maxSelections?: number;
    isRequired?: boolean;
    items: Array<{ name: string; price: number; sortOrder?: number }>;
  },
) {
  const outletId = requireOutletId(user);
  const sel = mapSelection(input.selectionType, input.minSelections, input.maxSelections);

  const group = await app.prisma.$transaction(async (tx) => {
    const g = await tx.addonGroup.create({
      data: {
        outletId,
        name: input.name.trim(),
        selectionType: sel.selectionType,
        minSelect: sel.minSelect,
        maxSelect: sel.maxSelect,
        isRequired: input.isRequired ?? false,
      },
    });
    for (let i = 0; i < input.items.length; i++) {
      const it = input.items[i]!;
      await tx.addonOption.create({
        data: {
          groupId: g.id,
          name: it.name,
          price: it.price,
          sortOrder: it.sortOrder ?? i,
        },
      });
    }
    return g;
  });

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "addon_group_created",
    entityId: group.id,
  });

  return { id: group.id };
}

export async function updateAddonGroup(
  app: FastifyInstance,
  user: JwtUser,
  id: string,
  patch: Partial<{
    name: string;
    selectionType: "single" | "multiple";
    minSelections: number;
    maxSelections: number;
    isRequired: boolean;
    items: Array<{ id?: string; name: string; price: number; sortOrder?: number }>;
  }>,
) {
  const outletId = requireOutletId(user);

  const existing = await app.prisma.addonGroup.findFirst({
    where: { id, outletId, isActive: true },
    include: { options: { where: { isActive: true } } },
  });
  if (!existing) throw new NotFoundError("Addon group not found");

  await app.prisma.$transaction(async (tx) => {
    const data: Record<string, unknown> = {};
    if (patch.name !== undefined) data.name = patch.name.trim();
    if (patch.selectionType !== undefined) {
      const sel = mapSelection(patch.selectionType, patch.minSelections ?? existing.minSelect, patch.maxSelections ?? existing.maxSelect);
      data.selectionType = sel.selectionType;
      data.minSelect = sel.minSelect;
      data.maxSelect = sel.maxSelect;
    } else {
      if (patch.minSelections !== undefined) data.minSelect = patch.minSelections;
      if (patch.maxSelections !== undefined) data.maxSelect = patch.maxSelections;
    }
    if (patch.isRequired !== undefined) data.isRequired = patch.isRequired;
    if (Object.keys(data).length) {
      await tx.addonGroup.update({ where: { id }, data: data as object });
    }

    if (patch.items) {
      const incomingIds = new Set(patch.items.filter((it) => it.id).map((it) => it.id!));
      for (const o of existing.options) {
        if (!incomingIds.has(o.id)) {
          await tx.addonOption.update({ where: { id: o.id }, data: { isActive: false } });
        }
      }
      for (let i = 0; i < patch.items.length; i++) {
        const it = patch.items[i]!;
        if (it.id) {
          const cur = await tx.addonOption.findFirst({ where: { id: it.id, groupId: id, isActive: true } });
          if (!cur) throw new NotFoundError(`Addon item ${it.id} not found in this group`);
          await tx.addonOption.update({
            where: { id: it.id },
            data: {
              name: it.name,
              price: it.price,
              sortOrder: it.sortOrder ?? i,
              isActive: true,
            },
          });
        } else {
          await tx.addonOption.create({
            data: { groupId: id, name: it.name, price: it.price, sortOrder: it.sortOrder ?? i },
          });
        }
      }
    }
  });

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "addon_group_updated",
    entityId: id,
  });

  return { success: true };
}

export async function softDeleteAddonGroup(app: FastifyInstance, user: JwtUser, id: string) {
  const outletId = requireOutletId(user);

  const existing = await app.prisma.addonGroup.findFirst({ where: { id, outletId, isActive: true } });
  if (!existing) throw new NotFoundError("Addon group not found");

  const links = await app.prisma.menuItemAddonGroup.findMany({
    where: { addonGroupId: id, isActive: true, menuItem: { isActive: true } },
    include: { menuItem: { select: { name: true } } },
  });
  if (links.length > 0) {
    const names = links.map((l) => l.menuItem.name);
    throw new ConflictError(`Cannot delete addon group linked to active menu items: ${names.join(", ")}`);
  }

  await app.prisma.addonGroup.update({ where: { id }, data: { isActive: false } });
  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "addon_group_deleted",
    entityId: id,
  });

  return { success: true };
}

export async function updateAddonOption(
  app: FastifyInstance,
  user: JwtUser,
  groupId: string,
  itemId: string,
  patch: Partial<{ name: string; price: number; sortOrder: number; isActive: boolean }>,
) {
  const outletId = requireOutletId(user);

  const group = await app.prisma.addonGroup.findFirst({ where: { id: groupId, outletId, isActive: true } });
  if (!group) throw new NotFoundError("Addon group not found");

  const opt = await app.prisma.addonOption.findFirst({ where: { id: itemId, groupId, isActive: true } });
  if (!opt) throw new NotFoundError("Addon item not found");

  await app.prisma.addonOption.update({
    where: { id: itemId },
    data: {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.price !== undefined ? { price: patch.price } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
    },
  });

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);
  return { success: true };
}
