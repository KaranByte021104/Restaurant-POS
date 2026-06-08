import type { FastifyInstance } from "fastify";

type AppRedis = FastifyInstance["redis"];

export const OWNER_DASHBOARD_INVALIDATE_CHANNEL = "owner:dashboard:invalidate";

export type OwnerDashboardInvalidateScope = "order_complete" | "payment" | "order_create" | "shift" | "summary";

const SUMMARY_PERIODS = ["today", "yesterday", "this_month", "last_month"] as const;

function summaryKeys(merchantId: string): string[] {
  return SUMMARY_PERIODS.map((p) => `dashboard:summary:${merchantId}:${p}`);
}

export async function deleteOwnerDashboardKeys(
  redis: AppRedis,
  merchantId: string,
  scope: OwnerDashboardInvalidateScope,
): Promise<void> {
  const keys: string[] = [];
  if (scope === "order_complete" || scope === "payment" || scope === "summary") {
    keys.push(...summaryKeys(merchantId));
  }
  if (scope === "order_complete") {
    keys.push(`dashboard:chart:${merchantId}`, `dashboard:top-products:${merchantId}`);
  }
  if (
    scope === "order_complete" ||
    scope === "payment" ||
    scope === "order_create" ||
    scope === "shift"
  ) {
    keys.push(`dashboard:outlets-status:${merchantId}`);
  }
  if (keys.length === 0) return;
  await redis.del(...keys);
}

export async function publishOwnerDashboardInvalidate(
  redis: AppRedis,
  merchantId: string,
  scope: OwnerDashboardInvalidateScope,
): Promise<void> {
  await redis.publish(
    OWNER_DASHBOARD_INVALIDATE_CHANNEL,
    JSON.stringify({ merchantId, scope }),
  );
}

let subscriber: AppRedis | null = null;

/** Subscribe on each API instance so cache invalidation propagates when handlers publish. */
export function startOwnerDashboardCacheSubscriber(app: FastifyInstance): void {
  if (subscriber) return;
  try {
    subscriber = app.redis.duplicate();
  } catch {
    return;
  }

  void subscriber.subscribe(OWNER_DASHBOARD_INVALIDATE_CHANNEL).catch((err: unknown) => {
    app.log.warn({ err }, "owner dashboard cache subscriber subscribe failed");
  });

  subscriber.on("message", (_channel: string, message: string) => {
    try {
      const parsed = JSON.parse(message) as { merchantId?: string; scope?: OwnerDashboardInvalidateScope };
      if (!parsed.merchantId || !parsed.scope) return;
      void deleteOwnerDashboardKeys(app.redis, parsed.merchantId, parsed.scope);
    } catch {
      /* ignore */
    }
  });
}

/** Fastify 5 sets `started` after `ready()` resolves — `addHook` is not allowed then; call this from shutdown before `app.close()`. */
export async function stopOwnerDashboardCacheSubscriber(): Promise<void> {
  if (!subscriber) return;
  try {
    await subscriber.quit();
  } catch {
    subscriber.disconnect();
  }
  subscriber = null;
}

export async function ownerDashboardNotify(
  app: FastifyInstance,
  merchantId: string,
  scope: OwnerDashboardInvalidateScope,
): Promise<void> {
  await publishOwnerDashboardInvalidate(app.redis, merchantId, scope);
  await deleteOwnerDashboardKeys(app.redis, merchantId, scope);
}
