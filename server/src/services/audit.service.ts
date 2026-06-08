import type { FastifyInstance } from "fastify";

type AuditInput = {
  merchantId: string;
  actorId?: string | null;
  module: string;
  action: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
};

export async function writeAuditLog(app: FastifyInstance, input: AuditInput) {
  await app.prisma.auditLog.create({
    data: {
      merchantId: input.merchantId,
      actorId: input.actorId ?? null,
      module: input.module,
      action: input.action,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? null,
    },
  });
}
