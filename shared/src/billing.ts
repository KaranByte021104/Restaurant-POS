/** Bill preview / finalisation breakdown (Sprint 7). Amounts are in major currency units (e.g. INR). */

export type BillLineTaxMode = "cgst_sgst" | "igst" | "none";

export type BillLineBreakdown = {
  orderItemId: string;
  menuItemName: string;
  quantity: number;
  /** Line subtotal from order rows before discounts (pre-tax list). */
  lineSubtotal: number;
  itemDiscountAmount: number;
  orderDiscountShare: number;
  /** Pre-tax amount after all discounts. */
  taxableAmount: number;
  taxMode: BillLineTaxMode;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  /** Line total including tax for this line (exclusive accounting view). */
  lineTotalWithTax: number;
};

export type GstSlabSummaryRow = {
  slabLabel: string;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  taxableAmount: number;
};

export type BillAdditionalChargeRow = {
  chargeId: string;
  name: string;
  amount: number;
  taxAmount: number;
  isTaxable: boolean;
};

/** Every outlet charge that applies to this order’s service mode, for toggle UI. */
export type BillAdditionalChargeOption = {
  chargeId: string;
  name: string;
  isApplied: boolean;
  /** Amount that would be added if applied (rupees). */
  amountIfApplied: number;
  /** Tax on that amount if applied (rupees). */
  taxIfApplied: number;
  isTaxable: boolean;
};

export type BillBreakdown = {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  additionalCharges: number;
  additionalChargesTax: number;
  tipAmount: number;
  totalAmount: number;
  lines: BillLineBreakdown[];
  gstSlabSummary: GstSlabSummaryRow[];
  additionalChargeLines: BillAdditionalChargeRow[];
  additionalChargeOptions: BillAdditionalChargeOption[];
};
