import type { PrismaClient } from "@prisma/client";

/**
 * PostgreSQL sequence per outlet for gap-free GST invoice numbers.
 * Sequences are created in the Sprint 7 migration and when new outlets are created — not in Prisma schema.
 *
 * Purchase order numbers use a sibling sequence `po_seq_<outlet>` (see `po-sequence.service.ts` and
 * `createOutlet` in `outlet.service.ts`).
 */
export function invoiceSequenceName(outletId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(outletId)) {
    throw new Error("Invalid outlet id for invoice sequence");
  }
  return `invoice_seq_${outletId.replace(/-/g, "_")}`;
}

export async function ensureInvoiceSequence(
  db: Pick<PrismaClient, "$executeRawUnsafe">,
  outletId: string,
): Promise<void> {
  const name = invoiceSequenceName(outletId);
  await db.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS "${name}" AS INTEGER MINVALUE 1 START 1`);
}

export async function nextInvoiceSequenceValue(
  db: Pick<PrismaClient, "$queryRawUnsafe">,
  outletId: string,
): Promise<number> {
  const name = invoiceSequenceName(outletId);
  const rows = await db.$queryRawUnsafe<Array<{ v: bigint }>>(`SELECT nextval('"${name}"') AS v`);
  const v = rows[0]?.v;
  if (v === undefined) throw new Error("nextval returned no row");
  return Number(v);
}
