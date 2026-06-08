import type { Server as HttpServer } from "node:http";
import type { FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { config } from "../config.js";
import { registerManagerSocket, unregisterManagerSocket } from "../services/outlet-manager-socket-registry.service";

let io: Server | null = null;

function isManagerOrOwnerRole(role: unknown): boolean {
  return role === "manager" || role === "owner";
}

export function setupSocket(server: HttpServer, app: FastifyInstance): Server {
  io = new Server(server, {
    cors: {
      origin: config.CLIENT_URL,
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    const managerOutlets = new Set<string>();

    socket.on("join_outlet", (payload: { outlet_id?: string; role?: string }) => {
      if (!payload?.outlet_id) return;
      socket.join(`outlet:${payload.outlet_id}`);
      if (isManagerOrOwnerRole(payload.role)) {
        void registerManagerSocket(app, payload.outlet_id, socket.id);
        managerOutlets.add(payload.outlet_id);
      }
    });

    socket.on("join_merchant", (payload: { merchant_id?: string; role?: string }) => {
      if (!payload?.merchant_id) return;
      if (payload.role !== "owner") return;
      socket.join(`merchant:${payload.merchant_id}`);
    });

    socket.on("disconnect", () => {
      for (const oid of managerOutlets) {
        void unregisterManagerSocket(app, oid, socket.id);
      }
      managerOutlets.clear();
    });
  });

  return io;
}

export function getIo(): Server {
  if (!io) throw new Error("Socket.io has not been initialized.");
  return io;
}
