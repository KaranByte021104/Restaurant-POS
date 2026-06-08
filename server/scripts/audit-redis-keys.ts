/**
 * Lists Redis keys with TTL = -1 (no expiry). Sprint 22 hygiene check.
 * Run: pnpm --filter @pos/server exec tsx scripts/audit-redis-keys.ts
 */
import Redis from "ioredis";
import { config } from "../src/config.js";

async function main() {
  const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 });
  try {
    let cursor = "0";
    const bad: string[] = [];
    do {
      const [next, keys] = await redis.scan(cursor, "COUNT", "500");
      cursor = next;
      for (const k of keys) {
        const ttl = await redis.ttl(k);
        if (ttl === -1) bad.push(k);
      }
    } while (cursor !== "0");

    if (bad.length === 0) {
      console.log("No keys without TTL found (or database empty).");
    } else {
      console.log(`Keys with no expiry (TTL -1): ${bad.length}`);
      for (const k of bad.slice(0, 200)) console.log(`  ${k}`);
      if (bad.length > 200) console.log(`  ... and ${bad.length - 200} more`);
    }
  } finally {
    redis.disconnect();
  }
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
