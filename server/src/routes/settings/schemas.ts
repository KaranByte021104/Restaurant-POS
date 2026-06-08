import { z } from "zod";

/** Sprint 15 — partial matrix: only include roles/keys that change. */
export const PatchPermissionsMatrixBodySchema = z.record(
  z.enum(["owner", "manager", "cashier", "waiter", "kitchen_staff"]),
  z.record(z.string(), z.boolean()),
);

export const PatchShopBodySchema = z
  .object({
    businessName: z.string().min(1).optional(),
    tradeName: z.string().nullable().optional(),
    businessType: z.string().max(120).nullable().optional(),
    phone: z.string().min(8).max(20).optional(),
    gstin: z.string().min(8).max(20).nullable().optional(),
    pan: z.string().max(20).nullable().optional(),
    preferredLanguage: z.string().min(2).max(20).optional(),
    outletName: z.string().min(1).optional(),
    outletPhone: z.string().min(8).max(20).nullable().optional(),
    timezone: z.string().min(2).optional(),
    /** @deprecated Prefer structured address fields; still supported. */
    address: z.string().nullable().optional(),
    addressLine1: z.string().nullable().optional(),
    city: z.string().max(120).nullable().optional(),
    state: z.string().max(120).nullable().optional(),
    postalCode: z.string().max(20).nullable().optional(),
    /** Stored in `OutletPreferences.configJson.shopContact.managerName` (Sprint 15 shop UI). */
    managerName: z.string().max(120).nullable().optional(),
  })
  .strict();

export const PatchMerchantAccountBodySchema = z
  .object({
    currentPassword: z.string().min(1),
    newEmail: z.string().email().optional(),
    newPassword: z.string().min(8).optional(),
  })
  .strict();

export const PatchOutletPreferencesBodySchema = z.record(z.string(), z.unknown());

export const AssignRegisterDeviceBodySchema = z.object({
  deviceIdentifier: z.string().min(1).max(500),
});

export const CreateStaffBodySchema = z.object({
  full_name: z.string().min(2),
  email: z.string().email().optional(),
  phone: z.string().min(8).max(20).optional(),
  pin: z.string().regex(/^\d{4}$/).optional(),
  role: z.enum(["manager", "cashier", "waiter", "kitchen_staff"]),
  commission_type: z.string().optional(),
  commission_value: z.number().nonnegative().optional(),
});

export const UpdateStaffBodySchema = CreateStaffBodySchema.partial().extend({
  role: z.enum(["manager", "cashier", "waiter", "kitchen_staff"]).optional(),
});

export const StaffIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const OutletIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const CreateOutletBodySchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2).max(40).optional(),
  timezone: z.string().min(2),
  currency: z.string().length(3).optional(),
  gstin: z.string().min(8).max(20).optional(),
  phone: z.string().min(8).max(20).optional(),
  address_line1: z.string().optional(),
  address_line2: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postal_code: z.string().optional(),
  country: z.string().optional(),
});

export const PatchOutletBodySchema = CreateOutletBodySchema.partial().extend({
  /** Plain 4-digit PIN; stored as bcrypt on `OutletPreferences.kitchenPin`. Send `""` to clear and disable KDS PIN login. */
  kitchen_pin: z.union([z.string().regex(/^\d{4}$/), z.literal("")]).optional(),
});

const hourRow = z.object({
  day_of_week: z.number().int().min(1).max(7),
  open_time: z.string().min(1),
  close_time: z.string().min(1),
  is_closed: z.boolean(),
});

export const PutOutletHoursBodySchema = z.object({
  days: z.array(hourRow).length(7),
});

export const CreateRegisterBodySchema = z.object({
  register_name: z.string().min(1).max(120),
});

export const PatchRegisterBodySchema = z.object({
  register_name: z.string().min(1).max(120).optional(),
  is_active: z.boolean().optional(),
});

export const RegisterIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const LoyaltyTierRowSchema = z.object({
  tierName: z.string().min(1).max(50),
  tierOrder: z.coerce.number().int().min(1),
  minSpend: z.coerce.number().nonnegative(),
  maxSpend: z.coerce.number().nonnegative().nullable(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable(),
});

export const PutLoyaltyTierConfigBodySchema = z.object({
  tiers: z.array(LoyaltyTierRowSchema),
});
