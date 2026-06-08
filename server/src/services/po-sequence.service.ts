import type { PrismaClient } from "@prisma/client";

/**
 * PostgreSQL sequence per outlet for purchase order numbers — not in Prisma schema.
 * Created alongside `invoice_seq_<outlet>` when an outlet is created (see `outlet.service.ts`).
 */
export function poSequenceName(outletId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(outletId)) {
    throw new Error("Invalid outlet id for PO sequence");
  }
  return `po_seq_${outletId.replace(/-/g, "_")}`;
}

export async function ensurePoSequence(
  db: Pick<PrismaClient, "$executeRawUnsafe">,
  outletId: string,
): Promise<void> {
  const name = poSequenceName(outletId);
  await db.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "${name}" AS INTEGER MINVALUE 1 START 1`);
}

export async function nextPoSequenceValue(
  db: Pick<PrismaClient, "$queryRawUnsafe">,
  outletId: string,
): Promise<number> {
  const name = poSequenceName(outletId);
  const rows = await db.$queryRawUnsafe<Array<{ v: bigint }>>(`SELECT nextval('"${name}"') AS v`);
  const v = rows[0]?.v;
  if (v === undefined) throw new Error("nextval returned no row");
  return Number(v);
}

/** `YYYYMM` in the outlet's IANA timezone (for PO-YYYYMM-#####). */
export function yearMonthInOutletTimezone(outletTimezone: string, at = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: outletTimezone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(at);
  const y = parts.find((p) => p.type === "year")?.value ?? "0000";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${y}${m.padStart(2, "0")}`;
}

export function formatPoNumber(outletTimezone: string, sequence: number, at = new Date()): string {
  const yyyymm = yearMonthInOutletTimezone(outletTimezone, at);
  const seq = String(sequence).padStart(5, "0");
  return `PO-${yyyymm}-${seq}`;
}
