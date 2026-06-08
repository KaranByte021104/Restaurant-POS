# Production checklist

Complete this list before going live with a new restaurant.

## Infrastructure

- [ ] PostgreSQL 16 installed and running.
- [ ] Redis 7 installed and running.
- [ ] PM2 installed globally (`npm i -g pm2`).
- [ ] PM2 startup configured (`pm2 startup` then follow the printed command).
- [ ] Production `.env` (or `.env.production`) set with real secrets — no sample JWT values.
- [ ] `prisma migrate deploy` completed successfully against production.
- [ ] Seed or manual bootstrap completed as agreed with the merchant.
- [ ] PM2 shows the API **online** (`pm2 status`).
- [ ] Health check OK: open `http://<server>:<port>/health` in a browser or `curl` it.

## Application configuration

- [ ] Merchant account created and onboarding finished.
- [ ] Outlet address, GSTIN, and timezone correct.
- [ ] At least one **register** created and assigned to each terminal device.
- [ ] Tax groups match the restaurant’s registration.
- [ ] Menu (categories and items) entered or imported.
- [ ] Staff created with correct **roles** and **PINs**.
- [ ] Outlet preferences reviewed (loyalty, discounts, KOT, receipt text, kitchen PIN).
- [ ] Additional charges configured if used.
- [ ] Kitchen stations / KDS settings verified if using KDS.

## Security

- [ ] JWT secrets are **64+** random characters (or at least above the 32-character minimum).
- [ ] Owner password is strong and not a default from training.
- [ ] Firewall allows only required ports (e.g. API from LAN; HTTPS from internet for cloud dashboard).
- [ ] TLS certificate valid on any public dashboard host.

## Testing

- [ ] End-to-end test order: create → kitchen (if used) → pay → receipt.
- [ ] KDS receives updates in real time.
- [ ] PDF invoice download works.
- [ ] Shift open and close tested.
- [ ] Offline buffer smoke-tested if used (disconnect, order, reconnect, sync).
- [ ] Reports show sensible numbers for test data.

## Backup

- [ ] Daily `pg_dump` (or equivalent) scheduled.
- [ ] Restore drill performed once on a copy of the database.
- [ ] Backup storage: local + off-site (S3/R2 or second location).
