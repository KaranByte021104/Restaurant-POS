import { createHash } from "node:crypto";
import { hostname, networkInterfaces, platform } from "node:os";

/**
 * Stable per-machine id for register binding (Sprint 21).
 * Uses hostname + first non-internal MAC + platform, hashed SHA-256.
 */
export function computeDeviceFingerprint(): string {
  const nets = networkInterfaces();
  let mac = "";
  for (const addrs of Object.values(nets)) {
    if (!addrs) continue;
    for (const a of addrs) {
      if (a.internal || a.mac === "00:00:00:00:00:00") continue;
      if (a.mac) {
        mac = a.mac;
        break;
      }
    }
    if (mac) break;
  }
  const raw = `${hostname()}|${mac}|${platform()}`;
  return createHash("sha256").update(raw, "utf8").digest("hex");
}
