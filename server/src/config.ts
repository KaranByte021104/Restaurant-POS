import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const configDir = path.dirname(fileURLToPath(import.meta.url));
/** Repo root `.env`, then `server/.env`, then cwd `.env` (later wins). Works when `pnpm dev` cwd is not the repo root. */
dotenv.config({ path: path.resolve(configDir, "../../.env") });
dotenv.config({ path: path.resolve(configDir, "../.env"), override: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });

const EnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(10),
  JWT_REFRESH_SECRET: z.string().min(10),
  JWT_EXPIRY: z.string().default("15m"),
  JWT_REFRESH_EXPIRY: z.string().default("7d"),
  PORT: z.coerce.number().int().positive().default(3001),
  CLIENT_URL: z.string().url().default("http://localhost:5173"),
  NODE_ENV: z.enum(["development", "production"]).default("development"),
  VITE_API_URL: z.string().url().optional(),
  /** Local shop logo uploads (Sprint 15); Sprint 21 moves to R2. */
  UPLOADS_DIR: z.string().optional(),
  /** Optional SMTP for owner morning briefing (Sprint 16). If unset, briefing job skips send. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === "1" || v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().email().optional(),
  /** Cloudflare R2 (S3-compatible). When all are set, logos and menu images use R2 instead of local disk. */
  R2_ACCOUNT_ID: z.string().min(3).optional(),
  R2_ACCESS_KEY_ID: z.string().min(3).optional(),
  R2_SECRET_ACCESS_KEY: z.string().min(3).optional(),
  R2_BUCKET_NAME: z.string().min(1).optional(),
  R2_PUBLIC_URL: z.string().url().optional(),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment variables: ${parsed.error.message}`);
}

const d = parsed.data;
if (d.NODE_ENV === "production" && (d.JWT_SECRET.length < 32 || d.JWT_REFRESH_SECRET.length < 32)) {
  throw new Error(
    "In production, JWT_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters (64+ random bytes recommended). See .env.example.",
  );
}

const r2Configured =
  Boolean(d.R2_ACCOUNT_ID && d.R2_ACCESS_KEY_ID && d.R2_SECRET_ACCESS_KEY && d.R2_BUCKET_NAME && d.R2_PUBLIC_URL);

export const config = {
  ...parsed.data,
  uploadsDir: parsed.data.UPLOADS_DIR ?? path.resolve(configDir, "../../uploads"),
  r2: r2Configured
    ? {
        accountId: d.R2_ACCOUNT_ID!,
        accessKeyId: d.R2_ACCESS_KEY_ID!,
        secretAccessKey: d.R2_SECRET_ACCESS_KEY!,
        bucketName: d.R2_BUCKET_NAME!,
        publicUrl: d.R2_PUBLIC_URL!.replace(/\/$/, ""),
      }
    : null,
  smtp: {
    host: parsed.data.SMTP_HOST,
    port: parsed.data.SMTP_PORT,
    secure: parsed.data.SMTP_SECURE ?? false,
    user: parsed.data.SMTP_USER,
    pass: parsed.data.SMTP_PASS,
    from: parsed.data.SMTP_FROM,
  },
};

export function isSmtpConfigured(): boolean {
  const s = config.smtp;
  return Boolean(s.host && s.port && s.from);
}
