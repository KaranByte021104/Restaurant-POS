import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, JwtUser } from "fastify";
import { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { config } from "../config.js";
import { writeAuditLog } from "./audit.service";
import { uploadFile } from "./storageService.js";

const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function shopLogoDir(): string {
  return join(config.uploadsDir, "shop-logos");
}

export async function getShopSettings(app: FastifyInstance, user: JwtUser) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const [merchant, outlet, prefsRow] = await Promise.all([
    app.prisma.merchant.findFirst({
      where: { id: user.merchant_id, isActive: true },
      select: {
        legalName: true,
        tradeName: true,
        email: true,
        phone: true,
        gstin: true,
        pan: true,
        logoUrl: true,
        businessType: true,
        preferredLanguage: true,
      },
    }),
    app.prisma.outlet.findFirst({
      where: { id: user.outlet_id, merchantId: user.merchant_id, isActive: true },
      select: {
        name: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        postalCode: true,
        country: true,
        currency: true,
        timezone: true,
        gstin: true,
        phone: true,
      },
    }),
    app.prisma.outletPreferences.findUnique({
      where: { outletId: user.outlet_id },
      select: { configJson: true },
    }),
  ]);

  if (!merchant) throw new NotFoundError("Merchant not found");
  if (!outlet) throw new NotFoundError("Outlet not found");

  const addressParts = [
    outlet.addressLine1,
    outlet.addressLine2,
    [outlet.city, outlet.state, outlet.postalCode].filter(Boolean).join(", "),
    outlet.country,
  ].filter(Boolean);

  const cfg = (prefsRow?.configJson as Record<string, unknown> | null) ?? {};
  const shopContact =
    typeof cfg.shopContact === "object" && cfg.shopContact !== null && !Array.isArray(cfg.shopContact)
      ? (cfg.shopContact as Record<string, unknown>)
      : {};
  const managerName =
    typeof shopContact.managerName === "string" && shopContact.managerName.trim()
      ? shopContact.managerName.trim()
      : null;

  return {
    businessName: merchant.legalName,
    tradeName: merchant.tradeName,
    email: merchant.email,
    phone: merchant.phone,
    gstin: merchant.gstin,
    pan: merchant.pan,
    logoUrl: merchant.logoUrl,
    businessType: merchant.businessType,
    preferredLanguage: merchant.preferredLanguage ?? "en",
    outletName: outlet.name,
    address: addressParts.join("\n") || null,
    addressLine1: outlet.addressLine1,
    city: outlet.city,
    state: outlet.state,
    postalCode: outlet.postalCode,
    managerName,
    outletPhone: outlet.phone,
    currency: outlet.currency,
    timezone: outlet.timezone,
    outletGstin: outlet.gstin,
  };
}

export async function patchShopSettings(
  app: FastifyInstance,
  user: JwtUser,
  body: Record<string, unknown>,
) {
  if (!user.outlet_id) throw new ForbiddenError("Outlet context required");

  const merchantFields: Record<string, unknown> = {};
  const outletFields: Record<string, unknown> = {};

  const mMap: Record<string, string> = {
    businessName: "legalName",
    tradeName: "tradeName",
    businessType: "businessType",
    phone: "phone",
    gstin: "gstin",
    pan: "pan",
    preferredLanguage: "preferredLanguage",
  };
  const oMap: Record<string, keyof {
    name: string;
    phone: string;
    timezone: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  }> = {
    outletName: "name",
    outletPhone: "phone",
    timezone: "timezone",
    addressLine1: "addressLine1",
    city: "city",
    state: "state",
    postalCode: "postalCode",
  };

  if (user.role !== "owner") {
    for (const k of Object.keys(mMap)) {
      if (body[k] !== undefined) throw new ForbiddenError("Only owner can update merchant shop fields");
    }
  }

  if (user.role !== "owner" && user.role !== "manager") {
    for (const k of Object.keys(oMap)) {
      if (body[k] !== undefined) throw new ForbiddenError("Only manager or owner can update outlet shop fields");
    }
    if (body.address !== undefined) throw new ForbiddenError("Only manager or owner can update outlet shop fields");
    if (body.managerName !== undefined) throw new ForbiddenError("Only manager or owner can update outlet shop fields");
  }

  if (user.role === "owner") {
    for (const [api, col] of Object.entries(mMap)) {
      if (body[api] !== undefined) merchantFields[col] = body[api];
    }
  }

  if (user.role === "owner" || user.role === "manager") {
    for (const [api, col] of Object.entries(oMap)) {
      if (body[api] !== undefined) outletFields[col] = body[api];
    }
    if (body.address !== undefined) {
      outletFields.addressLine1 = String(body.address ?? "").trim() || null;
    }
  }

  const shouldPatchManagerName =
    body.managerName !== undefined && (user.role === "owner" || user.role === "manager");

  if (
    Object.keys(merchantFields).length === 0 &&
    Object.keys(outletFields).length === 0 &&
    !shouldPatchManagerName
  ) {
    return getShopSettings(app, user);
  }

  await app.prisma.$transaction(async (tx) => {
    if (Object.keys(merchantFields).length > 0) {
      await tx.merchant.update({
        where: { id: user.merchant_id },
        data: merchantFields as object,
      });
    }
    if (Object.keys(outletFields).length > 0) {
      await tx.outlet.update({
        where: { id: user.outlet_id! },
        data: outletFields as object,
      });
    }
    if (shouldPatchManagerName) {
      const row = await tx.outletPreferences.findUnique({
        where: { outletId: user.outlet_id! },
        select: { configJson: true },
      });
      const cur = (row?.configJson as Record<string, unknown>) ?? {};
      const prevContact =
        typeof cur.shopContact === "object" && cur.shopContact !== null && !Array.isArray(cur.shopContact)
          ? { ...(cur.shopContact as Record<string, unknown>) }
          : {};
      const raw = body.managerName;
      const next =
        raw === null || raw === undefined ? null : String(raw).trim() || null;
      prevContact.managerName = next;
      await tx.outletPreferences.update({
        where: { outletId: user.outlet_id! },
        data: {
          configJson: { ...cur, shopContact: prevContact } as Prisma.InputJsonValue,
        },
      });
    }
  });

  if (
    (Object.keys(outletFields).length > 0 && outletFields.timezone !== undefined) ||
    shouldPatchManagerName
  ) {
    const { invalidateOutletPreferencesCache } = await import("./preferences.service");
    await invalidateOutletPreferencesCache(app, user.outlet_id);
  }

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "settings",
    action: "shop_settings_updated",
    entityId: user.outlet_id!,
    metadata: {
      merchantKeys: Object.keys(merchantFields),
      outletKeys: Object.keys(outletFields),
      managerNameUpdated: shouldPatchManagerName,
    },
  });

  return getShopSettings(app, user);
}

export async function saveShopLogo(
  app: FastifyInstance,
  user: JwtUser,
  file: { mimetype: string; file: AsyncIterable<Buffer> },
): Promise<{ logoUrl: string }> {
  if (user.role !== "owner") throw new ForbiddenError("Only owner may upload the shop logo");
  if (!LOGO_TYPES.has(file.mimetype)) {
    throw new ValidationError("Logo must be JPEG, PNG, or WebP.");
  }

  const ext =
    file.mimetype === "image/jpeg" ? "jpg" : file.mimetype === "image/png" ? "png" : "webp";
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of file.file) {
    size += chunk.length;
    if (size > LOGO_MAX_BYTES) {
      throw new ValidationError("Logo must be at most 2MB.");
    }
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const body = Buffer.concat(chunks);

  let logoUrl: string;
  if (config.r2) {
    const key = `logos/${user.merchant_id}/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
    logoUrl = await uploadFile(body, key, file.mimetype);
  } else {
    await mkdir(shopLogoDir(), { recursive: true });
    const filename = `${randomUUID()}.${ext}`;
    const absPath = join(shopLogoDir(), filename);
    await writeFile(absPath, body);
    logoUrl = `/uploads/shop-logos/${filename}`;
  }

  const prev = await app.prisma.merchant.findFirst({
    where: { id: user.merchant_id },
    select: { logoUrl: true },
  });

  await app.prisma.merchant.update({
    where: { id: user.merchant_id },
    data: { logoUrl },
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "settings",
    action: "shop_logo_updated",
    entityId: user.merchant_id,
    metadata: { previous: prev?.logoUrl ?? null, logoUrl },
  });

  return { logoUrl };
}
