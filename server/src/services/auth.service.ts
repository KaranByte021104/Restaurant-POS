import bcrypt from "bcryptjs";
import type { Staff, StaffRole } from "@prisma/client";
import type { FastifyInstance, JwtUser } from "fastify";
import { config } from "../config.js";
import { ConflictError, ForbiddenError, NotFoundError, ServiceUnavailableError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";
import { ensureDefaultRolePermissionsForMerchant } from "./role-permission-defaults.service";
import { ensureOwnerStaffForOutlet } from "./owner-staff.service";
import { ensureInvoiceSequence } from "./invoice-sequence.service";
import { seedDefaultLoyaltyTierConfigRows } from "./loyalty-tier-config.service.js";

const REFRESH_PREFIX = "refresh";
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7;

type TokenResponse = {
  accessToken: string;
  refreshToken: string;
  user: JwtUser;
  name?: string;
};

export async function registerMerchant(
  app: FastifyInstance,
  input: { business_name: string; email: string; phone: string; password: string },
): Promise<TokenResponse> {
  const existing = await app.prisma.merchant.findUnique({ where: { email: input.email } });
  if (existing) throw new ConflictError("Email already exists");

  const passwordHash = await bcrypt.hash(input.password, 12);
  const merchant = await app.prisma.$transaction(async (tx) => {
    const created = await tx.merchant.create({
      data: {
        legalName: input.business_name,
        email: input.email,
        phone: input.phone,
        passwordHash,
        onboardingPhase: 1,
      },
    });
    return created;
  });
  await seedDefaultLoyaltyTierConfigRows(app, merchant.id);

  const user: JwtUser = {
    merchant_id: merchant.id,
    outlet_id: null,
    staff_id: null,
    role: "owner",
    register_id: null,
    onboarding_phase: merchant.onboardingPhase,
  };
  await writeAuditLog(app, {
    merchantId: merchant.id,
    module: "auth",
    action: "merchant_registered",
    entityId: merchant.id,
  });
  return issueTokenPair(app, merchant.id, user);
}

export async function onboarding(
  app: FastifyInstance,
  user: JwtUser,
  input: Record<string, unknown>,
): Promise<{ onboardingPhase: number; accessToken: string; refreshToken: string; user: JwtUser }> {
  const merchantRow = await app.prisma.merchant.findUniqueOrThrow({
    where: { id: user.merchant_id },
    select: { onboardingPhase: true },
  });
  const dbPhase = merchantRow.onboardingPhase;

  if (dbPhase === 1) {
    const data = input as {
      outlet_name: string;
      address_line1: string;
      city: string;
      state: string;
      pincode: string;
      gstin?: string;
      outlet_phone: string;
      timezone: string;
    };
    const outlet = await app.prisma.outlet.create({
      data: {
        merchantId: user.merchant_id,
        name: data.outlet_name,
        code: `OUT-${Date.now()}`,
        timezone: data.timezone,
        phone: data.outlet_phone,
        addressLine1: data.address_line1,
        city: data.city,
        state: data.state,
        postalCode: data.pincode,
        country: "India",
        gstin: data.gstin ?? null,
      },
    });
    /** Per-outlet PostgreSQL sequence for GST invoice numbers — not managed by Prisma. */
    await ensureInvoiceSequence(app.prisma, outlet.id);
    await app.prisma.register.create({
      data: {
        outletId: outlet.id,
        name: "Counter 1",
      },
    });
    await app.prisma.merchant.update({
      where: { id: user.merchant_id },
      data: { onboardingPhase: 2 },
    });
    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: user.staff_id,
      module: "onboarding",
      action: "phase_2_completed",
      entityId: outlet.id,
    });
    await ensureDefaultRolePermissionsForMerchant(app.prisma, user.merchant_id);
    const ownerStaff = await ensureOwnerStaffForOutlet(app.prisma, user.merchant_id, outlet.id);
    const nextUser: JwtUser = {
      merchant_id: user.merchant_id,
      outlet_id: outlet.id,
      staff_id: ownerStaff.id,
      role: "owner",
      register_id: null,
      onboarding_phase: 2,
    };
    const tokens = await issueTokenPair(app, user.merchant_id, nextUser);
    return { onboardingPhase: 2, ...tokens };
  }

  if (dbPhase === 2) {
    const data = input as { business_type: string; pan?: string; gstin?: string; logo_url?: string };
    const outlet = await app.prisma.outlet.findFirst({
      where: { merchantId: user.merchant_id, isActive: true },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    if (!outlet) throw new NotFoundError("Outlet not found for merchant");

    await app.prisma.$transaction([
      app.prisma.merchant.update({
        where: { id: user.merchant_id },
        data: {
          businessType: data.business_type,
          pan: data.pan ?? null,
          gstin: data.gstin,
          logoUrl: data.logo_url,
          onboardingPhase: 3,
        },
      }),
      app.prisma.outletPreferences.upsert({
        where: { outletId: outlet.id },
        update: {},
        create: {
          outletId: outlet.id,
          activeDays: [1, 2, 3, 4, 5, 6, 7],
        },
      }),
    ]);

    await writeAuditLog(app, {
      merchantId: user.merchant_id,
      actorId: user.staff_id,
      module: "onboarding",
      action: "phase_3_completed",
      entityId: outlet.id,
    });
    await ensureDefaultRolePermissionsForMerchant(app.prisma, user.merchant_id);
    const ownerStaff = await ensureOwnerStaffForOutlet(app.prisma, user.merchant_id, outlet.id);
    const nextUser: JwtUser = {
      merchant_id: user.merchant_id,
      outlet_id: outlet.id,
      staff_id: ownerStaff.id,
      role: "owner",
      register_id: null,
      onboarding_phase: 3,
    };
    const tokens = await issueTokenPair(app, user.merchant_id, nextUser);
    return { onboardingPhase: 3, ...tokens };
  }

  throw new ForbiddenError("Onboarding already completed");
}

export async function loginWithPassword(
  app: FastifyInstance,
  input: { email: string; password: string },
): Promise<TokenResponse> {
  const merchant = await app.prisma.merchant.findUnique({ where: { email: input.email } });
  if (merchant) {
    const isValid = await bcrypt.compare(input.password, merchant.passwordHash);
    if (!isValid) throw new ForbiddenError("Invalid credentials");
    const outlet = await app.prisma.outlet.findFirst({
      where: { merchantId: merchant.id, isActive: true },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    let staffId: string | null = null;
    let ownerDisplayName: string | null = null;
    if (outlet) {
      const ownerStaff = await ensureOwnerStaffForOutlet(app.prisma, merchant.id, outlet.id);
      staffId = ownerStaff.id;
      const ownerRow = await app.prisma.staff.findFirst({
        where: { id: ownerStaff.id, isActive: true },
        select: { fullName: true },
      });
      ownerDisplayName = ownerRow?.fullName?.trim() || null;
    }
    const user: JwtUser = {
      merchant_id: merchant.id,
      outlet_id: outlet?.id ?? null,
      staff_id: staffId,
      role: "owner",
      register_id: null,
      onboarding_phase: merchant.onboardingPhase,
    };
    return issueTokenPair(
      app,
      merchant.id,
      user,
      undefined,
      ownerDisplayName || merchant.legalName?.trim() || "Owner",
    );
  }

  const staff = await app.prisma.staff.findUnique({
    where: { email: input.email },
    include: { merchant: true },
  });
  if (!staff?.passwordHash) throw new ForbiddenError("Invalid credentials");
  const isValid = await bcrypt.compare(input.password, staff.passwordHash);
  if (!isValid) throw new ForbiddenError("Invalid credentials");
  const register = staff.outletId
    ? await app.prisma.register.findFirst({
        where: { outletId: staff.outletId, isActive: true },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      })
    : null;

  const user: JwtUser = {
    merchant_id: staff.merchantId,
    outlet_id: staff.outletId,
    staff_id: staff.id,
    role: staff.role,
    register_id: register?.id ?? null,
  };
  return issueTokenPair(app, staff.id, user, undefined, staff.fullName?.trim() || undefined);
}

const PIN_ROLE_ORDER: StaffRole[] = ["owner", "manager", "cashier", "waiter", "kitchen_staff"];

const PIN_ROLE_LABEL: Record<StaffRole, string> = {
  owner: "Admin",
  manager: "Manager",
  cashier: "Cashier",
  waiter: "Waiter",
  kitchen_staff: "Kitchen",
};

export type PinRoleListItem = { role: StaffRole; label: string };

/** Distinct roles that have at least one active staff member with a PIN (compact kiosk UI). */
export async function listOutletRolesForPinLogin(app: FastifyInstance, outletId: string): Promise<PinRoleListItem[]> {
  const outlet = await app.prisma.outlet.findFirst({
    where: { id: outletId, isActive: true },
    select: { id: true },
  });
  if (!outlet) throw new NotFoundError("Outlet not found");

  const grouped = await app.prisma.staff.groupBy({
    by: ["role"],
    where: { outletId, isActive: true, pin: { not: null } },
  });

  const present = new Set(grouped.map((g) => g.role));

  let ownerDisplayName: string | null = null;
  if (present.has("owner")) {
    const ownerRow = await app.prisma.staff.findFirst({
      where: { outletId, isActive: true, role: "owner", pin: { not: null } },
      select: { fullName: true },
      orderBy: { fullName: "asc" },
    });
    ownerDisplayName = ownerRow?.fullName?.trim() || null;
  }

  return PIN_ROLE_ORDER.filter((r) => present.has(r)).map((role) => ({
    role,
    label:
      role === "owner"
        ? ownerDisplayName
          ? `${PIN_ROLE_LABEL.owner} (${ownerDisplayName})`
          : PIN_ROLE_LABEL.owner
        : PIN_ROLE_LABEL[role],
  }));
}

export async function loginWithPin(
  app: FastifyInstance,
  input: { outlet_id: string; pin: string; staff_id?: string; role?: StaffRole },
): Promise<TokenResponse> {
  let staff: Staff | null = null;

  if (input.staff_id) {
    const row = await app.prisma.staff.findFirst({
      where: { id: input.staff_id, outletId: input.outlet_id, isActive: true },
    });
    if (!row?.pin) throw new ForbiddenError("Invalid PIN");
    const ok = await bcrypt.compare(input.pin, row.pin);
    if (!ok) throw new ForbiddenError("Invalid PIN");
    staff = row;
  } else if (input.role) {
    const candidates = await app.prisma.staff.findMany({
      where: { outletId: input.outlet_id, isActive: true, pin: { not: null }, role: input.role },
    });
    for (const candidate of candidates) {
      if (candidate.pin && (await bcrypt.compare(input.pin, candidate.pin))) {
        staff = candidate;
        break;
      }
    }
  } else {
    const candidates = await app.prisma.staff.findMany({
      where: { outletId: input.outlet_id, isActive: true, pin: { not: null } },
    });
    for (const candidate of candidates) {
      if (candidate.pin && (await bcrypt.compare(input.pin, candidate.pin))) {
        staff = candidate;
        break;
      }
    }
  }

  if (!staff) throw new ForbiddenError("Invalid PIN");
  const register = staff.outletId
    ? await app.prisma.register.findFirst({
        where: { outletId: staff.outletId, isActive: true },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      })
    : null;

  const user: JwtUser = {
    merchant_id: staff.merchantId,
    outlet_id: staff.outletId,
    staff_id: staff.id,
    role: staff.role,
    register_id: register?.id ?? null,
  };
  return issueTokenPair(app, staff.id, user, undefined, staff.fullName?.trim() || undefined);
}

export async function refreshAccessToken(app: FastifyInstance, token: string): Promise<TokenResponse> {
  const decoded = await app.jwt.verify<JwtUser & { sub: string }>(token, {
    secret: config.JWT_REFRESH_SECRET,
  });
  const key = `${REFRESH_PREFIX}:${decoded.sub}`;
  const stored = await app.redis.get(key);
  if (!stored || stored !== token) throw new ForbiddenError("Invalid refresh token");

  const user: JwtUser = {
    merchant_id: decoded.merchant_id,
    outlet_id: decoded.outlet_id,
    staff_id: decoded.staff_id,
    role: decoded.role,
    register_id: decoded.register_id,
    onboarding_phase: decoded.onboarding_phase,
    kds_only: decoded.kds_only,
    kds: decoded.kds,
  };
  return issueTokenPair(app, decoded.sub, user, token);
}

export async function logout(app: FastifyInstance, token: string) {
  const decoded = await app.jwt.verify<{ sub: string }>(token, { secret: config.JWT_REFRESH_SECRET });
  await app.redis.del(`${REFRESH_PREFIX}:${decoded.sub}`);
}

export async function getMerchantOnboardingStatus(app: FastifyInstance, user: JwtUser) {
  const merchant = await app.prisma.merchant.findFirst({
    where: { id: user.merchant_id, isActive: true },
    select: { onboardingPhase: true, email: true, passwordHash: true },
  });
  if (!merchant) throw new NotFoundError("Merchant not found");

  const [outletCount, registerCount, menuCount, taxCount, shiftCount] = await Promise.all([
    app.prisma.outlet.count({ where: { merchantId: user.merchant_id, isActive: true } }),
    app.prisma.register.count({
      where: { outlet: { merchantId: user.merchant_id }, isActive: true },
    }),
    app.prisma.menuItem.count({
      where: { outlet: { merchantId: user.merchant_id }, isActive: true },
    }),
    app.prisma.taxGroup.count({ where: { merchantId: user.merchant_id, isActive: true } }),
    app.prisma.shift.count({
      where: { outlet: { merchantId: user.merchant_id } },
    }),
  ]);

  const checklist = [
    {
      id: "merchant_credentials",
      label: "Merchant account has email and password",
      done: Boolean(merchant.email?.trim() && merchant.passwordHash),
    },
    {
      id: "outlet_and_register",
      label: "At least one outlet and one register",
      done: outletCount >= 1 && registerCount >= 1,
    },
    {
      id: "onboarding_phase_3",
      label: "Onboarding phase 3 complete",
      done: merchant.onboardingPhase >= 3,
    },
    {
      id: "menu_configured",
      label: "At least one active menu item",
      done: menuCount >= 1,
    },
    {
      id: "tax_configured",
      label: "At least one tax group",
      done: taxCount >= 1,
    },
    {
      id: "shift_opened_once",
      label: "A shift has been opened at least once",
      done: shiftCount >= 1,
    },
  ];

  const doneCount = checklist.filter((c) => c.done).length;
  return {
    onboardingPhase: merchant.onboardingPhase,
    checklist,
    completionPercentage: Math.round((100 * doneCount) / checklist.length),
  };
}

async function issueTokenPair(
  app: FastifyInstance,
  subject: string,
  user: JwtUser,
  tokenToRotate?: string,
  displayName?: string,
): Promise<TokenResponse> {
  const accessExpiresIn = user.kds_only || user.kds ? "24h" : config.JWT_EXPIRY;
  const accessToken = await app.jwt.sign(user, {
    sub: subject,
    expiresIn: accessExpiresIn,
    secret: config.JWT_SECRET,
  });
  const refreshToken = await app.jwt.sign(user, {
    sub: subject,
    expiresIn: config.JWT_REFRESH_EXPIRY,
    secret: config.JWT_REFRESH_SECRET,
  });

  const key = `${REFRESH_PREFIX}:${subject}`;
  try {
    if (tokenToRotate) await app.redis.del(key);
    await app.redis.set(key, refreshToken, "EX", REFRESH_TTL_SECONDS);
  } catch {
    throw new ServiceUnavailableError(
      "Session store (Redis) is not available. Ensure something is listening on REDIS_URL (e.g. Memurai on Windows with `memurai-cli ping`, or Redis via `docker compose up -d`), then try again.",
    );
  }

  return { accessToken, refreshToken, user, ...(displayName ? { name: displayName } : {}) };
}

/** Informational check for Electron: compares client fingerprint to `Register.deviceIdentifier`. */
export async function verifyRegisterDeviceFingerprint(
  app: FastifyInstance,
  user: JwtUser,
  registerId: string,
  deviceFingerprint: string,
): Promise<{ matches: boolean | null; registered: boolean }> {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const reg = await app.prisma.register.findFirst({
    where: { id: registerId, outletId: user.outlet_id, isActive: true },
    select: { deviceIdentifier: true },
  });
  if (!reg) throw new NotFoundError("Register not found");

  const fp = deviceFingerprint.trim();
  if (!reg.deviceIdentifier) {
    return { matches: null, registered: false };
  }

  return {
    matches: reg.deviceIdentifier === fp,
    registered: true,
  };
}
