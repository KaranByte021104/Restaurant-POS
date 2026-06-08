import { z } from "zod";
import { isStoredMenuItemImagePath } from "../../services/menu-image.service";

/** Empty clears the image; otherwise allow our stored path or any http(s) URL (legacy rows). */
const menuItemImageUrlValue = z.union([
  z.literal(""),
  z
    .string()
    .min(1)
    .max(2048)
    .transform((s) => s.trim())
    .refine((t) => t.length > 0, { message: "Invalid image URL" })
    .refine(
      (t) => {
        if (isStoredMenuItemImagePath(t)) return true;
        try {
          const u = new URL(t);
          return u.protocol === "http:" || u.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Invalid image URL" },
    ),
]);

export const CreateCategoryBodySchema = z.object({
  name: z.string().min(1),
  colorHex: z.string().optional().nullable(),
  parentCategoryId: z.string().uuid().optional().nullable(),
  sortOrder: z.number().int().optional(),
  kitchenStation: z.string().optional().nullable(),
  slaMins: z.number().int().nonnegative().optional().nullable(),
});

export const PatchCategoryBodySchema = CreateCategoryBodySchema.partial();

export const CategoryIdParamSchema = z.object({ id: z.string().uuid() });

export const ReorderCategoriesBodySchema = z.object({
  orders: z.array(z.object({ id: z.string().uuid(), sortOrder: z.number().int() })).min(1),
});

const variantInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  price: z.number().nonnegative(),
  sku: z.string().optional().nullable(),
  sortOrder: z.number().int().optional(),
});

export const CreateMenuItemBodySchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  sku: z.string().optional().nullable(),
  imageUrl: menuItemImageUrlValue.optional().nullable(),
  basePrice: z.number().nonnegative(),
  taxGroupId: z.string().uuid().optional().nullable(),
  sortOrder: z.number().int().optional(),
  isVeg: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  variants: z.array(variantInput.omit({ id: true })).optional().default([]),
  addonGroupIds: z.array(z.string().uuid()).optional().default([]),
});

export const PatchMenuItemBodySchema = z
  .object({
    categoryId: z.string().uuid().optional(),
    name: z.string().min(1).optional(),
    description: z.string().optional().nullable(),
    sku: z.string().optional().nullable(),
    imageUrl: menuItemImageUrlValue.optional().nullable(),
    basePrice: z.number().nonnegative().optional(),
    taxGroupId: z.string().uuid().optional().nullable(),
    sortOrder: z.number().int().optional(),
    isVeg: z.boolean().optional(),
    isAvailable: z.boolean().optional(),
    variants: z.array(variantInput).optional(),
    addonGroupIds: z.array(z.string().uuid()).optional(),
  })
  .partial();

export const MenuItemIdParamSchema = z.object({ id: z.string().uuid() });

export const ListMenuItemsQuerySchema = z.object({
  categoryId: z.string().uuid().optional(),
  available: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === "true" ? true : v === "false" ? false : undefined)),
  q: z.string().optional(),
});

export const AvailabilityBodySchema = z.object({
  isAvailable: z.boolean(),
});

export const CreateAddonGroupBodySchema = z.object({
  name: z.string().min(1),
  selectionType: z.enum(["single", "multiple"]),
  minSelections: z.number().int().nonnegative().optional(),
  maxSelections: z.number().int().nonnegative().optional(),
  isRequired: z.boolean().optional(),
  items: z.array(
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().min(1),
      price: z.number().nonnegative(),
      sortOrder: z.number().int().optional(),
    }),
  ),
});

export const PatchAddonGroupBodySchema = CreateAddonGroupBodySchema.partial().extend({
  items: CreateAddonGroupBodySchema.shape.items.optional(),
});

export const AddonGroupIdParamSchema = z.object({ id: z.string().uuid() });
export const AddonItemParamsSchema = z.object({
  id: z.string().uuid(),
  itemId: z.string().uuid(),
});

export const PatchAddonItemBodySchema = z
  .object({
    name: z.string().min(1).optional(),
    price: z.number().nonnegative().optional(),
    sortOrder: z.number().int().optional(),
    isActive: z.boolean().optional(),
  })
  .partial();

export const ItemScheduleParamsSchema = z.object({ itemId: z.string().uuid() });
export const ScheduleIdParamSchema = z.object({
  itemId: z.string().uuid(),
  scheduleId: z.string().uuid(),
});

export const CreateScheduleBodySchema = z.object({
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
  startTime: z.string().min(1),
  endTime: z.string().min(1),
  isActive: z.boolean().optional(),
});

export const PatchScheduleBodySchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    startTime: z.string().min(1).optional(),
    endTime: z.string().min(1).optional(),
    isActive: z.boolean().optional(),
  })
  .partial();
