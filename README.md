# Production-Grade Restaurant POS & Kitchen Display System (KDS)

A high-performance, multi-terminal Restaurant Point of Sale (POS) and Kitchen Display System (KDS) built as a modern monorepo using TypeScript, React, Fastify, Electron, PostgreSQL, and Redis.

---

## 🏗️ Project Architecture

This project is structured as a **pnpm monorepo** to maximize code reuse (e.g., shared types, validation schemas) and keep the services organized.

```mermaid
graph TD
    subgraph Client Applications
        A["Electron App (@pos/desktop)"] -->|Loads local bundle| B["React POS Web App (@pos/client)"]
        C["KDS Kitchen Screen"] -.->|WebSocket / HTTP| D["Fastify API (@pos/server)"]
        B -->|WebSocket / HTTP| D
    end

    subgraph Backend Services
        D -->|ORM| E[("PostgreSQL (Prisma)")]
        D -->|Cache & Sessions| F[("Redis (ioredis)")]
        D -->|Background Jobs| G[("BullMQ / Puppeteer")]
        D -->|Media Storage| H[("Cloudflare R2 / S3")]
    end

    subgraph Shared Libraries
        I["Shared Types & Schemas (@pos/shared)"] -.->|Imported by| B
        I -.->|Imported by| D
        I -.->|Imported by| A
    end
end
```

### Monorepo Packages
* **[`client`](file:///g:/Restaurant%20POS/client)**: A modern Single Page Application (SPA) built using **React 18**, **Vite**, and **TailwindCSS**. Features an interactive floor layout builder, fast checkout flows, shift management, and KDS views.
* **[`server`](file:///g:/Restaurant%20POS/server)**: An enterprise-grade, low-overhead REST and WebSocket API built with **Fastify**. Uses **Prisma** to interface with PostgreSQL and **Redis** for session caching, token blacklists, and rate-limiting.
* **[`desktop`](file:///g:/Restaurant%20POS/desktop)**: An **Electron** shell wrapper that bundles the React application into a native desktop package targeting Windows POS terminals.
* **[`shared`](file:///g:/Restaurant%20POS/shared)**: Shared code containing Zod schemas, TypeScript types, validation rules, and helpers imported by both client and server applications.

---

## ⚡ Tech Stack

| Layer | Technologies | Key Responsibilities |
|---|---|---|
| **Frontend UI** | React 18, Zustand, TanStack Query, TailwindCSS, Lucide Icons | Responsive layout, real-time client state, optimized data fetching, dynamic menus. |
| **Interactive UI** | DnD Kit | Interactive floor layout and drag-and-drop table configurations. |
| **Backend API** | Fastify, TypeScript, Node.js | Fast, schema-validated routing, WebSocket communication. |
| **Database & ORM** | PostgreSQL, Prisma ORM | SQL storage, schema migrations, and structured relationships. |
| **In-Memory Store** | Redis (ioredis), BullMQ | Token rotation blacklist, rate limiting, and background job queueing. |
| **Desktop Wrapper** | Electron, Electron Builder | Native OS integration, client build packaging (MSI / NSIS). |
| **PDF Processing** | Puppeteer Core, Chromium | Headless browser execution for rendering pixel-perfect PDF receipts. |

---

## ✨ Core Features

* **Real-time Synchronization**: Powered by **Socket.io**; when a server accepts an order, the Kitchen Display System (KDS) receives the ticket instantly.
* **Multi-Terminal Device Pairing**: Secure device authorization flow using unique hardware IDs, outlets, and registers to prevent unauthorized API calls.
* **Token Rotation Auth**: Dual-token JWT architecture (short-lived access token + secure refresh token stored in Redis).
* **Tax and Invoice Support**: Compliant receipt generation supporting GSTIN tax groups and item-wise split calculation.
* **Cloud Storage Offloading**: Automatic product logo/image upload to **Cloudflare R2** / AWS S3 with clean fallback to local storage.
* **Resilient Infrastructure**: PM2 system configurations, PostgreSQL dump backups, and system health checks.

---

## 🚀 Quick Start

### Prerequisites
* **Node.js** v20 LTS
* **pnpm** (installed via `npm install -g pnpm`)
* **Docker** & **Docker Compose** (optional, for starting local PostgreSQL & Redis)

### 1. Installation
Clone the repository and install all workspace dependencies:
```bash
pnpm install
```

### 2. Environment Setup
Copy the sample environment configuration to both root and server directories:
```bash
cp .env.example .env
cp .env.example server/.env
```
Open `.env` and configure your credentials. The defaults are set up to work out-of-the-box with the local Docker containers.

### 3. Database & Services Launch
Launch PostgreSQL and Redis containers, then apply database migrations and seed baseline data (categories, default admin account, outlet layouts):
```bash
# Start Docker Containers
pnpm docker:up

# Run Migrations & Seed Database
pnpm db:migrate
pnpm db:seed
```

### 4. Running Development Servers
To start the backend API and the Vite web client concurrently:
```bash
pnpm dev
```
The client will be running at [http://localhost:5173](http://localhost:5173) and the API server at [http://localhost:3001](http://localhost:3001).

To launch the dev environment with the **Electron desktop app**:
```bash
pnpm dev:electron
```

---

## 📦 Building & Distribution

### Build Web Applications
```bash
# Build shared library first, then client and server
pnpm build
```

### Build Desktop Application (Windows MSI)
```bash
pnpm electron:dist:msi
```
This command compiles the React assets, bundles them into Electron, and outputs a ready-to-install `.msi` file under the `/release` folder.

---

## 🛡️ Production & Security Checklist

For step-by-step production guidelines, see the detailed documents under the **[`docs/`](file:///g:/Restaurant%20POS/docs)** directory:
* **[Deployment Guide](file:///g:/Restaurant%20POS/docs/DEPLOYMENT.md)**: Set up on Ubuntu servers, PM2 configs, and network setup.
* **[First-Run Guide](file:///g:/Restaurant%20POS/docs/FIRST_RUN.md)**: In-app cashier onboarding.
* **[Production Checklist](file:///g:/Restaurant%20POS/docs/PRODUCTION_CHECKLIST.md)**: Steps required before going live.
