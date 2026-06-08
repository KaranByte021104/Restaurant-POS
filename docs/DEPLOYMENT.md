# Deployment guide

This document describes how to run the Restaurant POS stack for a small restaurant (one machine) or a small chain (server + terminals). It assumes you can open a terminal when the steps say so (Windows: type `cmd` or `PowerShell` in the Start menu).

## Requirements

| Item | Notes |
|------|--------|
| Windows 10/11 (64-bit) | For POS terminals and optional single-machine install |
| Ubuntu 22.04 LTS | Recommended for a dedicated server |
| 4 GB RAM minimum (8 GB recommended) | Server + PostgreSQL + Redis |
| 50 GB free disk | Database, logs, uploads / R2 offloading |
| Node.js 20 LTS | Same major version on server and build machine |
| PostgreSQL 16 | Primary database |
| Redis 7 | Sessions, cache, rate limits, BullMQ |
| pnpm | Install via `npm install -g pnpm` |

## Single-machine setup (Windows)

1. Install **PostgreSQL 16** from the official installer. Note the `postgres` user password you choose.
2. Install **Redis** (WSL2 Ubuntu with Redis, or Memurai on Windows). Confirm it answers to `redis-cli ping` → `PONG`.
3. Install **Node.js 20 LTS** and **pnpm**.
4. Clone this repository to a folder path **without spaces** if possible (e.g. `C:\pos\Restaurant-POS`).
5. Copy `.env.example` to `.env` in the repo root. Set at least:
   - `DATABASE_URL` — PostgreSQL connection string
   - `REDIS_URL` — Redis connection string
   - `JWT_SECRET` and `JWT_REFRESH_SECRET` — each **at least 32 characters** (use 64+ random bytes in production; see comments in `.env.example`)
   - `CLIENT_URL` — Vite dev URL or built client origin (e.g. `http://localhost:5173`)
6. From the repo root, run:

   ```text
   pnpm install
   pnpm --filter @pos/server exec prisma migrate deploy
   pnpm run seed
   ```

   If a command prints an error, stop and fix the message shown (often a wrong `DATABASE_URL` or missing Redis).

7. Start the API in production with PM2:

   ```text
   npm install -g pm2
   pm2 start ecosystem.config.js --env production
   pm2 save
   pm2 startup
   ```

8. Build the **Electron** MSI from the repo (`pnpm run build:win` at the root if configured), install it on the same PC, open **Settings / Setup**, and set the API URL to `http://localhost:3001` (or the port you configured).

## Multi-machine setup (Ubuntu server + Windows terminals)

1. On the **Ubuntu server**, install PostgreSQL 16, Redis 7, Node.js 20, pnpm, and PM2 (same commands as above).
2. Clone the repo, configure `.env` with `DATABASE_URL` and `REDIS_URL` pointing to **localhost** on the server.
3. Run `pnpm install`, `prisma migrate deploy`, and `pnpm run seed` on the server.
4. Start the API with `pm2 start ecosystem.config.js --env production`. Ensure firewall rules allow **TCP from your LAN** to the API port (default **3001**).
5. On each **Windows POS terminal**, install the Electron MSI. In terminal setup, set **API URL** to `http://<server-LAN-IP>:3001` (example: `http://192.168.1.50:3001`).
6. For an **owner dashboard** on a cloud VPS, repeat the server steps on the VPS, use a proper HTTPS reverse proxy (e.g. nginx + Let’s Encrypt), and set `CLIENT_URL` to your HTTPS front-end origin.

## Environment variables

See **`.env.example`** in the repository root for every variable, with short descriptions. Treat production secrets (JWT, database, R2 keys, SMTP) as confidential.

## Database backup

- **Daily dump** (Linux cron example): run `pg_dump` to a dated file under `/var/backups/pos/`.
- **Restore**: create an empty database, then `psql -f backup.sql` (or `pg_restore` for custom format).
- Optionally upload dumps to **S3 or R2** using your cloud provider’s CLI after `pg_dump`.

## Updating

- **Server**: pull the new code, run `pnpm install`, `pnpm --filter @pos/server exec prisma migrate deploy`, then `./scripts/deploy.sh` if you use it, or rebuild and `pm2 restart pos-server`.
- **Terminals**: distribute a new **MSI** build; installers upgrade the app in place (keep the same `upgradeCode` in electron-builder config once you ship).

## Troubleshooting

| Symptom | What to check |
|---------|----------------|
| API does not start | `pm2 logs pos-server` — Postgres up? Redis up? `.env` valid? |
| POS cannot connect | Ping server IP; Windows firewall; API URL includes `http://` and correct port |
| KDS not live | Browser/WebSocket blocked? Outlet and PIN correct? |
| PDF / invoice errors | Chromium path / headless deps on server; see server logs |

For first-time in-app steps for staff, see **`docs/FIRST_RUN.md`**. For go-live checks, see **`docs/PRODUCTION_CHECKLIST.md`**.
