import type { Outlet, PrismaClient } from "@prisma/client";
import type Redis from "ioredis";
import type { FastifyReply, FastifyRequest } from "fastify";

declare module "fastify" {
  interface FastifyJWT {
    payload: JwtUser;
    user: JwtUser;
  }

  interface JwtUser {
    merchant_id: string;
    outlet_id: string | null;
    staff_id: string | null;
    role: string;
    register_id: string | null;
    onboarding_phase?: number;
    /** When true, JWT from `POST /kitchen/auth` — POS routes reject via `assertNotKitchenOnlyToken`. */
    kds_only?: boolean;
    /** Explicit KDS claim (Sprint 22); must match `kds_only` for kitchen PIN tokens. */
    kds?: boolean;
  }

  interface FastifyInstance {
    prisma: PrismaClient;
    redis: Redis;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }

  interface FastifyRequest {
    outlet?: Outlet;
    outlets?: Outlet[];
  }
}
