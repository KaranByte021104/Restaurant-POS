import { z } from "zod";

export const MerchantRegisterBodySchema = z.object({
  business_name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(8).max(20),
  password: z.string().min(8),
});

export const OnboardingPhase2BodySchema = z.object({
  outlet_name: z.string().min(2),
  address_line1: z.string().min(2),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().min(3),
  gstin: z.string().min(8).max(20).optional(),
  outlet_phone: z.string().min(8).max(20),
  timezone: z.string().min(2),
});

export const OnboardingPhase3BodySchema = z.object({
  business_type: z.string().min(2),
  pan: z.string().min(8).max(20).optional(),
  gstin: z.string().min(8).max(20).optional(),
  logo_url: z.string().url().optional(),
});

export const LoginBodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

/** Electron terminal: verify hashed device fingerprint matches the register record (informational). */
export const DeviceCheckBodySchema = z.object({
  register_id: z.string().uuid(),
  device_fingerprint: z.string().min(16).max(128),
});

/** Matches Prisma `StaffRole`. */
export const StaffRolePinSchema = z.enum(["owner", "manager", "cashier", "waiter", "kitchen_staff"]);

export const PinLoginBodySchema = z.object({
  outlet_id: z.string().uuid(),
  pin: z.string().regex(/^\d{4}$/),
  /** Exact staff member (legacy / advanced). */
  staff_id: z.string().uuid().optional(),
  /** Kiosk: PIN must match an active staff member with this role at the outlet. */
  role: StaffRolePinSchema.optional(),
});

export const PinRolesQuerySchema = z.object({
  outlet_id: z.string().uuid(),
});
