import bcrypt from "bcryptjs";
import type { FastifyInstance, JwtUser } from "fastify";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../utils/errors.js";
import { writeAuditLog } from "./audit.service";

export async function getMerchantAccount(app: FastifyInstance, user: JwtUser) {
  if (user.role !== "owner") throw new ForbiddenError("Owner only");

  const merchant = await app.prisma.merchant.findFirst({
    where: { id: user.merchant_id, isActive: true },
    select: { email: true, createdAt: true },
  });
  if (!merchant) throw new NotFoundError("Merchant not found");

  const [outletCount, staffCount] = await Promise.all([
    app.prisma.outlet.count({ where: { merchantId: user.merchant_id, isActive: true } }),
    app.prisma.staff.count({ where: { merchantId: user.merchant_id, isActive: true } }),
  ]);

  return {
    planTier: "Professional",
    createdAt: merchant.createdAt.toISOString(),
    totalOutlets: outletCount,
    totalStaff: staffCount,
    billingContactEmail: merchant.email,
  };
}

export async function patchMerchantAccount(
  app: FastifyInstance,
  user: JwtUser,
  body: { currentPassword: string; newEmail?: string; newPassword?: string },
  clientIp: string | undefined,
) {
  if (user.role !== "owner") throw new ForbiddenError("Owner only");
  if (!body.currentPassword?.trim()) throw new ValidationError("currentPassword is required.");

  const merchant = await app.prisma.merchant.findFirst({
    where: { id: user.merchant_id, isActive: true },
  });
  if (!merchant) throw new NotFoundError("Merchant not found");

  const ok = await bcrypt.compare(body.currentPassword, merchant.passwordHash);
  if (!ok) throw new ValidationError("Current password is incorrect.");

  const data: { email?: string; passwordHash?: string } = {};
  if (body.newEmail !== undefined && body.newEmail.trim() !== "") {
    const email = body.newEmail.trim().toLowerCase();
    const taken = await app.prisma.merchant.findFirst({
      where: { email, NOT: { id: user.merchant_id } },
      select: { id: true },
    });
    if (taken) throw new ConflictError("That email is already in use.");
    data.email = email;
  }

  if (body.newPassword !== undefined && body.newPassword.length > 0) {
    if (body.newPassword.length < 8) {
      throw new ValidationError("newPassword must be at least 8 characters.");
    }
    data.passwordHash = await bcrypt.hash(body.newPassword, 10);
  }

  if (Object.keys(data).length === 0) {
    return { success: true, message: "No changes." };
  }

  await app.prisma.merchant.update({
    where: { id: user.merchant_id },
    data,
  });

  await writeAuditLog(app, {
    merchantId: user.merchant_id,
    actorId: user.staff_id,
    module: "auth",
    action: "merchant_credentials_updated",
    entityId: user.merchant_id,
    metadata: {
      ip: clientIp ?? null,
      changedEmail: Boolean(data.email),
      changedPassword: Boolean(data.passwordHash),
    },
  });

  return { success: true };
}
