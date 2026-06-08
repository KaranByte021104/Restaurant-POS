import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, NotFoundError } from "../utils/errors.js";
import { requireOutletId } from "../utils/outlet-user.js";
import { writeAuditLog } from "./audit.service";
import {
  getCachedJson,
  invalidateMenuCaches,
  menuCategoriesCacheKey,
  setCachedJson,
} from "./menu-cache.service";
import { emitMenuUpdated } from "./menu-socket.service";

type CatRow = {
  id: string;
  name: string;
  colorHex: string | null;
  sortOrder: number;
  isActive: boolean;
  kitchenStation: string | null;
  slaMins: number | null;
  parentId: string | null;
  activeItemCount: number;
  children: CatRow[];
};

function collectDescendantIds(categories: { id: string; parentId: string | null }[], rootId: string): Set<string> {
  const byParent = new Map<string | null, string[]>();
  for (const c of categories) {
    const list = byParent.get(c.parentId) ?? [];
    list.push(c.id);
    byParent.set(c.parentId, list);
  }
  const out = new Set<string>([rootId]);
  const stack = [...(byParent.get(rootId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    out.add(id);
    for (const ch of byParent.get(id) ?? []) stack.push(ch);
  }
  return out;
}

async function countItemsInSubtree(
  app: FastifyInstance,
  outletId: string,
  categoryId: string,
  flatCats: { id: string; parentId: string | null }[],
): Promise<number> {
  const ids = collectDescendantIds(flatCats, categoryId);
  const count = await app.prisma.menuItem.count({
    where: { outletId, categoryId: { in: [...ids] }, isActive: true },
  });
  return count;
}

export async function listCategoryTreeCached(app: FastifyInstance, user: JwtUser) {
  const outletId = requireOutletId(user);
  const key = menuCategoriesCacheKey(outletId);
  const cached = await getCachedJson<CatRow[]>(app, key);
  if (cached) return cached;

  const built = await buildCategoryTreeFromDb(app, outletId);
  await setCachedJson(app, key, built);
  return built;
}

export async function buildCategoryTreeFromDb(app: FastifyInstance, outletId: string): Promise<CatRow[]> {
  const categories = await app.prisma.menuCategory.findMany({
    where: { outletId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      colorHex: true,
      sortOrder: true,
      isActive: true,
      kitchenStation: true,
      slaMins: true,
      parentId: true,
    },
  });

  const itemCounts = await app.prisma.menuItem.groupBy({
    by: ["categoryId"],
    where: { outletId, isActive: true },
    _count: { _all: true },
  });
  const countMap = new Map(itemCounts.map((g) => [g.categoryId, g._count._all]));

  const flatForTree = categories.map((c) => ({ id: c.id, parentId: c.parentId }));

  const nodes = new Map<string, CatRow>();
  for (const c of categories) {
    const subtreeIds = collectDescendantIds(flatForTree, c.id);
    let activeItemCount = 0;
    for (const cid of subtreeIds) {
      activeItemCount += countMap.get(cid) ?? 0;
    }
    nodes.set(c.id, {
      id: c.id,
      name: c.name,
      colorHex: c.colorHex,
      sortOrder: c.sortOrder,
      isActive: c.isActive,
      kitchenStation: c.kitchenStation,
      slaMins: c.slaMins,
      parentId: c.parentId,
      activeItemCount,
      children: [],
    });
  }

  const roots: CatRow[] = [];
  for (const c of categories) {
    const node = nodes.get(c.id)!;
    if (c.parentId) {
      const parent = nodes.get(c.parentId);
      if (parent) parent.children.push(node);
      else roots.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortChildren = (row: CatRow) => {
    row.children.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    row.children.forEach(sortChildren);
  };
  roots.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  roots.forEach(sortChildren);
  return roots;
}

export async function createCategory(
  app: FastifyInstance,
  user: JwtUser,
  input: {
    name: string;
    colorHex?: string | null;
    parentCategoryId?: string | null;
    sortOrder?: number;
    kitchenStation?: string | null;
    slaMins?: number | null;
  },
) {
  const outletId = requireOutletId(user);

  if (input.parentCategoryId) {
    const parent = await app.prisma.menuCategory.findFirst({
      where: { id: input.parentCategoryId, outletId, isActive: true },
    });
    if (!parent) throw new NotFoundError("Parent category not found");
  }

  const row = await app.prisma.menuCategory.create({
    data: {
      outletId,
      name: input.name.trim(),
      colorHex: input.colorHex ?? null,
      parentId: input.parentCategoryId ?? null,
      sortOrder: input.sortOrder ?? 0,
      kitchenStation: input.kitchenStation ?? null,
      slaMins: input.slaMins ?? null,
    },
  });

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "category_created",
    entityId: row.id,
    metadata: { name: row.name },
  });

  return { id: row.id };
}

export async function updateCategory(
  app: FastifyInstance,
  user: JwtUser,
  id: string,
  patch: Partial<{
    name: string;
    colorHex: string | null;
    parentCategoryId: string | null;
    sortOrder: number;
    kitchenStation: string | null;
    slaMins: number | null;
  }>,
) {
  const outletId = requireOutletId(user);

  const existing = await app.prisma.menuCategory.findFirst({
    where: { id, outletId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Category not found");

  if (patch.parentCategoryId !== undefined && patch.parentCategoryId) {
    if (patch.parentCategoryId === id) throw new ConflictError("Category cannot be its own parent");
    const parent = await app.prisma.menuCategory.findFirst({
      where: { id: patch.parentCategoryId, outletId, isActive: true },
    });
    if (!parent) throw new NotFoundError("Parent category not found");
  }

  const data: Record<string, unknown> = {};
  if (patch.name !== undefined) data.name = patch.name.trim();
  if (patch.colorHex !== undefined) data.colorHex = patch.colorHex;
  if (patch.parentCategoryId !== undefined) data.parentId = patch.parentCategoryId;
  if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder;
  if (patch.kitchenStation !== undefined) data.kitchenStation = patch.kitchenStation;
  if (patch.slaMins !== undefined) data.slaMins = patch.slaMins;

  await app.prisma.menuCategory.update({ where: { id }, data: data as object });
  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "category_updated",
    entityId: id,
    metadata: patch,
  });

  return { success: true };
}

export async function softDeleteCategory(app: FastifyInstance, user: JwtUser, id: string) {
  const outletId = requireOutletId(user);

  const existing = await app.prisma.menuCategory.findFirst({
    where: { id, outletId, isActive: true },
  });
  if (!existing) throw new NotFoundError("Category not found");

  const flat = await app.prisma.menuCategory.findMany({
    where: { outletId, isActive: true },
    select: { id: true, parentId: true },
  });
  const count = await countItemsInSubtree(app, outletId, id, flat);
  if (count > 0) {
    throw new ConflictError(`Cannot delete category: ${count} active menu item(s) are assigned to this category or its subcategories.`);
  }

  await app.prisma.menuCategory.update({ where: { id }, data: { isActive: false } });
  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "menu",
    action: "category_deleted",
    entityId: id,
  });

  return { success: true };
}

export async function reorderCategories(
  app: FastifyInstance,
  user: JwtUser,
  _categoryId: string,
  orders: { id: string; sortOrder: number }[],
) {
  const outletId = requireOutletId(user);

  await app.prisma.$transaction(
    orders.map((o) =>
      app.prisma.menuCategory.updateMany({
        where: { id: o.id, outletId, isActive: true },
        data: { sortOrder: o.sortOrder },
      }),
    ),
  );

  await invalidateMenuCaches(app, outletId);
  emitMenuUpdated(outletId);
  return { success: true };
}
