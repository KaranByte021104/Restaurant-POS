import type { GstSlabSummaryRow } from "@pos/shared";
import { round2 } from "../services/reports/report-money.js";

function parseRateFromSlabLabel(label: string): number {
  const m = label.match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : 0;
}

/** Same shape as GST taxes report `byRate` rows. */
export function gstSlabSummaryToByRate(slabs: GstSlabSummaryRow[]) {
  return slabs
    .map((s) => {
      const cgstAmount = round2(s.cgst);
      const sgstAmount = round2(s.sgst);
      const igstAmount = round2(s.igst);
      const cessAmount = round2(s.cess);
      const taxableAmount = round2(s.taxableAmount);
      const totalTax = round2(cgstAmount + sgstAmount + igstAmount + cessAmount);
      return {
        rate: parseRateFromSlabLabel(s.slabLabel),
        slabLabel: s.slabLabel,
        taxableAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        cessAmount,
        totalTax,
      };
    })
    .sort((a, b) => a.rate - b.rate);
}
