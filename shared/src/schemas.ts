import { z } from "zod";

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const PinLoginSchema = z.object({
  outletId: z.string().uuid(),
  pin: z.string().regex(/^\d{4}$/, "PIN must be exactly 4 digits"),
});

export const MerchantRegisterSchema = z.object({
  legalName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(8).max(20),
  password: z.string().min(8),
  outletName: z.string().min(2),
  timezone: z.string().min(2),
  currency: z.string().length(3),
});

export const OnboardingPhase2Schema = z.object({
  merchantId: z.string().uuid(),
  outletId: z.string().uuid(),
  addressLine1: z.string().min(2),
  addressLine2: z.string().optional(),
  city: z.string().min(2),
  state: z.string().min(2),
  postalCode: z.string().min(3),
  country: z.string().min(2),
});

export const OnboardingPhase3Schema = z.object({
  merchantId: z.string().uuid(),
  businessType: z.string().min(2),
  pan: z.string().min(8).max(20),
  gstin: z.string().min(8).max(20).optional(),
  logoUrl: z.string().url().optional(),
});

export type LoginInput = z.infer<typeof LoginSchema>;
export type PinLoginInput = z.infer<typeof PinLoginSchema>;
export type MerchantRegisterInput = z.infer<typeof MerchantRegisterSchema>;
export type OnboardingPhase2Input = z.infer<typeof OnboardingPhase2Schema>;
export type OnboardingPhase3Input = z.infer<typeof OnboardingPhase3Schema>;
