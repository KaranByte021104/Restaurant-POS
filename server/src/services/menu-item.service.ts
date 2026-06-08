import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, NotFoundError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service";
import { computeIsAvailableNow } from "./menu-availability.service";
import {
  getCachedJson,
  invalidateMenuCaches,
  menuCategoriesCacheKey,
  menuItemsCacheKey,
  MENU_CACHE_TTL_SECONDS,
  setCachedJson,
} from "./menu-cache.service";
import { buildCategoryTreeFromDb } from "./menu-category.service";
import { taxGroupDisplay } from "./menu-item.helpers";
import { emitMenuUpdated } from "./menu-socket.service";
import { getMerchantDefaultActiveTaxGroup } from "./taxGroupDefaults.js";
import { uploadMenuItemImageBuffer } from "./menu-image.service";

const OPEN_ORDER_STATUSES = [
  "pending",
  "accepted",
  "created",
  "sent_to_kitchen",
  "preparing",
  "ready",
  "served",
  "billed",
] as const;

export type MenuItemListRow = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  sku: string | null;
  imageUrl: string | null;
  basePrice: number;
  sortOrder: number;
  isVeg: boolean;
  isAvailable: boolean;
  isActive: boolean;
  isAvailableNow: boolean;
  taxGroupId: string | null;
  taxGroup: { name: string; rate: number } | null;
  variants: Array<{
    id: string;
    name: string;
    price: number;
    sku: string | null;
    sortOrder: number;
    isActive: boolean;
  }>;
  addonGroupIds: string[];
};

function serializeSchedules(
  rows: Array<{ dayOfWeek: number; startTime: string; endTime: string; isActive: boolean }>,
) {
  return rows.map((s) => ({
    dayOfWeek: s.dayOfWeek,
    startTime: s.startTime,
    endTime: s.endTime,
    isActive: s.isActive,
  }));
}

export async function buildMenuItemsListPayload(
  app: FastifyInstance,
  outletId: string,
  timezone: string,
): Promise<MenuItemListRow[]> {
  const items = await app.prisma.menuItem.findMany({
    where: { outletId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      variants: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
      addonGroups: { where: { isActive: true }, select: { addonGroupId: true } },
      taxGroup: true,
      schedules: { where: { isActive: true } },
    },
  });

  return items.map((item) => {
    const sch = serializeSchedules(item.schedules);
    return {
      id: item.id,
      categoryId: item.categoryId,
      name: item.name,
      description: item.description,
      sku: item.sku,
      imageUrl: item.imageUrl,
      basePrice: Number(item.basePrice),
      sortOrder: item.sortOrder,
      isVeg: item.isVeg,
      isAvailable: item.isAvailable,
      isActive: item.isActive,
      isAvailableNow: computeIsAvailableNow(item.isAvailable, sch, timezone),
      taxGroupId: item.taxGroupId,
      taxGroup: item.taxGroup ? taxGroupDisplay(item.taxGroup) : null,
      variants: item.variants.map((v) => ({
        id: v.id,
        name: v.name,
        price: Number(v.price),
        sku: v.sku,
        sortOrder: v.sortOrder,
        isActive: v.isActive,
      })),
      addonGroupIds: item.addonGroups.map((a) => a.addonGroupId),
    };
  });
}

export function filterMenuItemsList(
  items: MenuItemListRow[],
  filters: { categoryId?: string; available?: boolean; q?: string },
): MenuItemListRow[] {
  let out = items;
  if (filters.categoryId) {
    out = out.filter((i) => i.categoryId === filters.categoryId);
  }
  if (filters.available !== undefined) {
    out = out.filter((i) => i.isAvailable === filters.available);
  }
  if (filters.q?.trim()) {
    const qq = filters.q.trim().toLowerCase();
    out = out.filter((i) => i.name.toLowerCase().includes(qq));
  }
  return out;
}

export async function listMenuItemsCached(
  app: FastifyInstance,
  user: JwtUser,
  timezone: string,
  filters: { categoryId?: string; available?: boolean; q?: string },
) {
  const outletId = requireOutletId(user);
  const key = menuItemsCacheKey(outletId);

  let all = await getCachedJson<MenuItemListRow[]>(app, key);
  if (!all) {
    all = await buildMenuItemsListPayload(app, outletId, timezone);
    await setCachedJson(app, key, all);
  }
  return filterMenuItemsList(all, filters);
}

export async function getMenuItemDetail(app: FastifyInstance, user: JwtUser, id: string, timezone: string) {
  const outletId = requireOutletId(user);

  const item = await app.prisma.menuItem.findFirst({
    where: { id, outletId, isActive: true },
    include: {
      variants: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
      taxGroup: true,
      schedules: { where: { isActive: true }, orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] },
      addonGroups: {
        where: { isActive: true },
        include: {
          addonGroup: {
            include: {
              options: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
            },
          },
        },
      },
    },
  });
  if (!item) throw new NotFoundError("Menu item not found");

  const sch = serializeSchedules(item.schedules);
  return {
    id: item.id,
    outletId: item.outletId,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    sku: item.sku,
    imageUrl: item.imageUrl,
    basePrice: Number(item.basePrice),
    taxGroupId: item.taxGroupId,
    sortOrder: item.sortOrder,
    isVeg: item.isVeg,
    isAvailable: item.isAvailable,
    isActive: item.isActive,
    isAvailableNow: computeIsAvailableNow(item.isAvailable, sch, timezone),
    taxGroup: item.taxGroup ? taxGroupDisplay(item.taxGroup) : null,
    variants: item.variants.map((v) => ({
      id: v.id,
      name: v.name,
      price: Number(v.price),
      sku: v.sku,
      sortOrder: v.sortOrder,
      isActive: v.isActive,
    })),
    schedules: item.schedules.map((s) => ({
      id: s.id,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      isActive: s.isActive,
    })),
    addonGroups: item.addonGroups.map((link) => ({
      id: link.addonGroup.id,
      name: link.addonGroup.name,
      selectionType: link.addonGroup.selectionType,
      minSelect: link.addonGroup.minSelect,
      maxSelect: link.addonGroup.maxSelect,
      isRequired: link.addonGroup.isRequired,
      items: link.addonGroup.options.map((o) => ({
        id: o.id,
        name: o.name,
        price: Number(o.price),
        sortOrder: o.sortOrder,
        isActive: o.isActive,
      })),
    })),
  };
}

export async function createMenuItem(
  app: FastifyInstance,
  user: JwtUser,
  input: {
    categoryId: string;
    name: string;
    description?: string | null;
    sku?: string | null;
    imageUrl?: string | null;
    basePrice: number;
    taxGroupId?: string | null;
    sortOrder?: number;
    isVeg?: boolean;
    isAvailable?: boolean;
    variants: Array<{ name: string; price: number; sku?: string | null; sortOrder?: number }>;
    addonGroupIds: string[];
  },
) {
  const outletId = requireOutletId(user);

  const cat = await app.prisma.menuCategory.findFirst({
    where: { id: input.categoryId, outletId, isActive: true },
  });
  if (!cat) throw new NotFoundError("Category not found");

  let taxGroupIdForCreate = input.taxGroupId;
  if (taxGroupIdForCreate) {
    const tg = await app.prisma.taxGroup.findFirst({
      where: { id: taxGroupIdForCreate, merchantId: user.merchant_id, isActive: true },
    });
    if (!tg) throw new NotFoundError("Tax group not found");
  } else {
    const def = await getMerchantDefaultActiveTaxGroup(app.prisma, user.merchant_id);
    taxGroupIdForCreate = def?.id ?? null;
  }

  for (const gid of input.addonGroupIds) {
    const g = await app.prisma.addonGroup.findFirst({ where: { id: gid, outletId, isActive: true } });
    if (!g) throw new NotFoundError(`Addon group ${gid} not found`);
  }

  const item = await app.prisma.$transaction(async (tx) => {
    const mi = await tx.menuItem.create({
      data: {
        outletId,
        categoryId: input.categoryId,
        name: input.name.trim(),
        description: input.description ?? null,
        sku: input.sku ?? null,
        imageUrl: input.imageUrl ?? null,
        basePrice: input.basePrice,
        taxGroupId: taxGroupIdForCreate,
        sortOrder: input.sortOrder ?? 0,
        isVeg: input.isVeg ?? false,
        isAvailable: input.isAvailable ?? true,
      },
    });
    for (let i = 0; i < input.variants.length; i++) {
      const v = input.variants[i]!;
      await tx.menuVariant.create({
        data: {
          itemId: mi.id,
          name: v.name,
          price: v.price,
          sku: v.sku ?? null,
          sortOrder: v.sortOrder ?? i,
        },
      });
    }
    for (const gid of input.addonGroupIds) {
      await tx.menuItemAddonGroup.create({
        data: { menuItemId: mi.id, addonGroupId: gid },
      });
    }
    return mi;
  });

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "item_created",
    entityId: item.id,
    metadata: { name: item.name },
  });

  return { id: item.id };
}

export async function updateMenuItem(
  app: FastifyInstance,
  user: JwtUser,
  id: string,
  patch: Partial<{
    categoryId: string;
    name: string;
    description: string | null;
    sku: string | null;
    imageUrl: string | null;
    basePrice: number;
    taxGroupId: string | null;
    sortOrder: number;
    isVeg: boolean;
    isAvailable: boolean;
    variants: Array<{ id?: string; name: string; price: number; sku?: string | null; sortOrder?: number }>;
    addonGroupIds: string[];
  }>,
) {
  const outletId = requireOutletId(user);

  const existing = await app.prisma.menuItem.findFirst({
    where: { id, outletId, isActive: true },
    include: { variants: { where: { isActive: true } } },
  });
  if (!existing) throw new NotFoundError("Menu item not found");

  if (patch.categoryId) {
    const cat = await app.prisma.menuCategory.findFirst({
      where: { id: patch.categoryId, outletId, isActive: true },
    });
    if (!cat) throw new NotFoundError("Category not found");
  }
  if (patch.taxGroupId !== undefined && patch.taxGroupId) {
    const tg = await app.prisma.taxGroup.findFirst({
      where: { id: patch.taxGroupId, merchantId: user.merchant_id, isActive: true },
    });
    if (!tg) throw new NotFoundError("Tax group not found");
  }
  if (patch.addonGroupIds) {
    for (const gid of patch.addonGroupIds) {
      const g = await app.prisma.addonGroup.findFirst({ where: { id: gid, outletId, isActive: true } });
      if (!g) throw new NotFoundError(`Addon group ${gid} not found`);
    }
  }

  await app.prisma.$transaction(async (tx) => {
    const data: Record<string, unknown> = {};
    if (patch.categoryId !== undefined) data.categoryId = patch.categoryId;
    if (patch.name !== undefined) data.name = patch.name.trim();
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.sku !== undefined) data.sku = patch.sku;
    if (patch.imageUrl !== undefined) data.imageUrl = patch.imageUrl;
    if (patch.basePrice !== undefined) data.basePrice = patch.basePrice;
    if (patch.taxGroupId !== undefined) data.taxGroupId = patch.taxGroupId;
    if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder;
    if (patch.isVeg !== undefined) data.isVeg = patch.isVeg;
    if (patch.isAvailable !== undefined) data.isAvailable = patch.isAvailable;
    if (Object.keys(data).length) {
      await tx.menuItem.update({ where: { id }, data: data as object });
    }

    if (patch.variants) {
      const incomingIds = new Set(patch.variants.filter((v) => v.id).map((v) => v.id!));
      for (const v of existing.variants) {
        if (!incomingIds.has(v.id)) {
          await tx.menuVariant.update({ where: { id: v.id }, data: { isActive: false } });
        }
      }
      for (let i = 0; i < patch.variants.length; i++) {
        const v = patch.variants[i]!;
        if (v.id) {
          const cur = await tx.menuVariant.findFirst({ where: { id: v.id, itemId: id, isActive: true } });
          if (!cur) throw new NotFoundError(`Variant ${v.id} not found on this item`);
          await tx.menuVariant.update({
            where: { id: v.id },
            data: {
              name: v.name,
              price: v.price,
              sku: v.sku ?? null,
              sortOrder: v.sortOrder ?? i,
              isActive: true,
            },
          });
        } else {
          await tx.menuVariant.create({
            data: {
              itemId: id,
              name: v.name,
              price: v.price,
              sku: v.sku ?? null,
              sortOrder: v.sortOrder ?? i,
            },
          });
        }
      }
    }

    if (patch.addonGroupIds) {
      await tx.menuItemAddonGroup.deleteMany({ where: { menuItemId: id } });
      for (const gid of patch.addonGroupIds) {
        await tx.menuItemAddonGroup.create({ data: { menuItemId: id, addonGroupId: gid } });
      }
    }
  });

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "item_updated",
    entityId: id,
    metadata: { keys: Object.keys(patch) },
  });

  return { success: true };
}

export async function softDeleteMenuItem(app: FastifyInstance, user: JwtUser, id: string) {
  const outletId = requireOutletId(user);

  const existing = await app.prisma.menuItem.findFirst({ where: { id, outletId, isActive: true } });
  if (!existing) throw new NotFoundError("Menu item not found");

  const blocking = await app.prisma.orderItem.findFirst({
    where: {
      menuItemId: id,
      isActive: true,
      order: {
        outletId,
        isActive: true,
        status: { in: [...OPEN_ORDER_STATUSES] },
      },
    },
  });
  if (blocking) {
    throw new ConflictError("Cannot delete menu item that appears in an open order.");
  }

  await app.prisma.menuItem.update({ where: { id }, data: { isActive: false } });
  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "item_deleted",
    entityId: id,
  });

  return { success: true };
}

export async function setMenuItemAvailability(app: FastifyInstance, user: JwtUser, id: string, isAvailable: boolean) {
  const outletId = requireOutletId(user);

  const n = await app.prisma.menuItem.updateMany({
    where: { id, outletId, isActive: true },
    data: { isAvailable },
  });
  if (n.count === 0) throw new NotFoundError("Menu item not found");

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);
  return { success: true };
}

export async function setMenuItemImageFromUpload(
  app: FastifyInstance,
  user: JwtUser,
  itemId: string,
  buffer: Buffer,
  mimetype: string,
  originalFilename?: string,
): Promise<{ imageUrl: string }> {
  const outletId = requireOutletId(user);

  const existing = await app.prisma.menuItem.findFirst({ where: { id: itemId, outletId, isActive: true } });
  if (!existing) throw new NotFoundError("Menu item not found");

  const imageUrl = await uploadMenuItemImageBuffer(outletId, itemId, buffer, mimetype, originalFilename);

  await app.prisma.menuItem.update({ where: { id: itemId }, data: { imageUrl } });
  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "item_image_updated",
    entityId: itemId,
    metadata: { outlet_id: outletId },
  });

  return { imageUrl };
}

export async function warmMenuCaches(app: FastifyInstance, outletId: string, timezone: string) {
  const categories = await buildCategoryTreeFromDb(app, outletId);
  const items = await buildMenuItemsListPayload(app, outletId, timezone);
  await app.redis.set(menuCategoriesCacheKey(outletId), JSON.stringify(categories), "EX", MENU_CACHE_TTL_SECONDS);
  await app.redis.set(menuItemsCacheKey(outletId), JSON.stringify(items), "EX", MENU_CACHE_TTL_SECONDS);
  return { categories: categories.length, items: items.length };
}
