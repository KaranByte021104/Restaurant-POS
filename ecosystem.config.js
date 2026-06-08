/**
 * PM2 production layout (Sprint 21).
 * Build the server first (`pnpm --filter @pos/server build` → `server/dist/server.js`).
 *
 * BullMQ-only `pos-worker` is specified in Sprint 21 but needs a dedicated worker entry file
 * (same bundle, no HTTP) before adding a second PM2 app — until then only `pos-server` is listed.
 */
module.exports = {
  apps: [
    {
      name: "pos-server",
      script: "server/dist/server.js",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "600M",
      autorestart: true,
      watch: false,
      min_uptime: 5000,
      max_restarts: 10,
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      error_file: "logs/error.log",
      out_file: "logs/out.log",
      env_production: {
        NODE_ENV: "production",
        PORT: process.env.PORT || "3001",
        DATABASE_URL: process.env.DATABASE_URL,
        REDIS_URL: process.env.REDIS_URL,
        JWT_SECRET: process.env.JWT_SECRET,
        JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
        JWT_EXPIRY: process.env.JWT_EXPIRY || "15m",
        JWT_REFRESH_EXPIRY: process.env.JWT_REFRESH_EXPIRY || "7d",
        CLIENT_URL: process.env.CLIENT_URL,
      },
    },
  ],
};
