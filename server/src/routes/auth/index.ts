import type { FastifyPluginAsync } from "fastify";
import { attachOutletContext } from "../../middleware/outletContext";
import {
  DeviceCheckBodySchema,
  LoginBodySchema,
  MerchantRegisterBodySchema,
  OnboardingPhase2BodySchema,
  OnboardingPhase3BodySchema,
  PinLoginBodySchema,
  PinRolesQuerySchema,
} from "./schemas.js";
import {
  getMerchantOnboardingStatus,
  listOutletRolesForPinLogin,
  loginWithPassword,
  loginWithPin,
  logout,
  onboarding,
  refreshAccessToken,
  registerMerchant,
  verifyRegisterDeviceFingerprint,
} from "../../services/auth.service";

const credentialRateLimit = {
  config: { rateLimit: { max: 10, timeWindow: 60_000 } },
} as const;

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/merchant/register", async (request) => {
    const body = MerchantRegisterBodySchema.parse(request.body);
    return registerMerchant(fastify, body);
  });

  fastify.get("/merchant/onboarding-status", { preHandler: [fastify.authenticate] }, async (request) => {
    return getMerchantOnboardingStatus(fastify, request.user);
  });

  fastify.patch("/merchant/onboarding", { preHandler: [fastify.authenticate] }, async (request) => {
    const currentPhase = request.user.onboarding_phase ?? 1;
    const payload =
      currentPhase === 1
        ? OnboardingPhase2BodySchema.parse(request.body)
        : OnboardingPhase3BodySchema.parse(request.body);
    return onboarding(fastify, request.user, payload);
  });

  fastify.post(
    "/login",
    { ...credentialRateLimit },
    async (request) => {
      const body = LoginBodySchema.parse(request.body);
      return loginWithPassword(fastify, body);
    },
  );

  fastify.post(
    "/device-check",
    { preHandler: [fastify.authenticate, attachOutletContext] },
    async (request) => {
      const body = DeviceCheckBodySchema.parse(request.body ?? {});
      return verifyRegisterDeviceFingerprint(
        fastify,
        request.user,
        body.register_id,
        body.device_fingerprint,
      );
    },
  );

  fastify.get("/pin-roles", async (request, reply) => {
    const parsed = PinRolesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({ message: "outlet_id must be a valid UUID" });
    }
    return listOutletRolesForPinLogin(fastify, parsed.data.outlet_id);
  });

  fastify.post(
    "/pin-login",
    { ...credentialRateLimit },
    async (request) => {
      const body = PinLoginBodySchema.parse(request.body);
      return loginWithPin(fastify, body);
    },
  );

  fastify.post("/refresh", async (request, reply) => {
    const authHeader = request.headers.authorization;
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    if (!token) return reply.status(401).send({ error: "Unauthorized", message: "Missing refresh token", statusCode: 401 });
    return refreshAccessToken(fastify, token);
  });

  fastify.post("/logout", async (request, reply) => {
    const authHeader = request.headers.authorization;
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    if (!token) return reply.status(401).send({ error: "Unauthorized", message: "Missing refresh token", statusCode: 401 });
    await logout(fastify, token);
    return { success: true };
  });
};
