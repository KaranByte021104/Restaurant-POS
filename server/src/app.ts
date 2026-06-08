import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import multipart from "@fastify/multipart";
import sensible from "@fastify/sensible";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import { config } from "./config.js";
import { prismaPlugin } from "./plugins/prisma.js";
import { redisPlugin } from "./plugins/redis.js";
import { rateLimitPlugin } from "./plugins/rateLimit.js";
import { appErrorHandler } from "./utils/errors.js";
import { loggerConfig } from "./utils/logger.js";
import { rootRoutes } from "./routes/index.js";
import { authMiddleware } from "./middleware/auth.js";
import { getHealthStatus } from "./services/health.service.js";

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "'self'";
  }
}

function buildHelmetOptions() {
  const clientOrigin = safeOrigin(config.CLIENT_URL);
  const imgSrc = ["'self'", "data:", "https:", clientOrigin];
  if (config.r2?.publicUrl) {
    try {
      imgSrc.push(`${new URL(config.r2.publicUrl).origin}/*`);
    } catch {
      /* ignore invalid R2 URL */
    }
  }

  const isProd = config.NODE_ENV === "production";

  return {
    crossOriginResourcePolicy: { policy: "cross-origin" as const },
    referrerPolicy: { policy: "no-referrer" as const },
    frameguard: { action: "deny" as const },
    xssFilter: true,
    noSniff: true,
    hsts: isProd ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    contentSecurityPolicy:
      isProd ?
        {
          directives: {
            defaultSrc: ["'self'"],
            baseUri: ["'self'"],
            fontSrc: ["'self'", "https://fonts.gstatic.com"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            scriptSrc: ["'self'"],
            imgSrc,
            connectSrc: ["'self'", clientOrigin],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
          },
        }
      : false,
  };
}

export function buildApp() {
  const app = Fastify({ logger: loggerConfig });

  app.register(cors, { origin: config.CLIENT_URL, credentials: true });
  app.register(helmet, buildHelmetOptions());
  app.register(multipart, { limits: { fileSize: 2 * 1024 * 1024 } });
  app.register(sensible);
  app.register(fastifyStatic, {
    root: path.resolve(config.uploadsDir),
    prefix: "/uploads/",
    decorateReply: false,
    cacheControl: true,
    maxAge: 3600,
    setHeaders(res) {
      res.setHeader("Access-Control-Allow-Origin", config.CLIENT_URL);
      res.setHeader("Access-Control-Allow-Credentials", "true");
    },
  });
  app.register(jwt, {
    secret: config.JWT_SECRET,
    sign: { expiresIn: config.JWT_EXPIRY },
  });

  app.register(prismaPlugin);
  app.register(redisPlugin);
  app.register(rateLimitPlugin);
  app.register(authMiddleware);

  app.setErrorHandler(appErrorHandler);
  app.get("/health", async () => getHealthStatus(app));
  app.register(rootRoutes, { prefix: "/api/v1" });

  return app;
}
