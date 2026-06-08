import type { TaxGroup } from "@prisma/client";

export function taxGroupDisplay(tg: Pick<TaxGroup, "name" | "cgstRate" | "sgstRate" | "igstRate" | "cessRate">): {
  name: string;
  rate: number;
} {
  const cgst = Number(tg.cgstRate);
  const sgst = Number(tg.sgstRate);
  const igst = Number(tg.igstRate);
  const cess = Number(tg.cessRate);
  const rate = cgst > 0 || sgst > 0 ? cgst + sgst + cess : igst + cess;
  return { name: tg.name, rate };
}
