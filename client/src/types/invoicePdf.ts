/** Matches `GET /orders/:id/invoice` payload (Sprint 18 backend). */
export type InvoiceLineItemPdf = {
  itemName: string;
  variantName: string | null;
  addons: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  taxableAmount: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  hsnCode: string | null;
};

export type GstSlabByRateRow = {
  rate: number;
  slabLabel: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalTax: number;
};

export type InvoicePaymentRowPdf = {
  paymentMode: string;
  amount: number;
  gatewayReference: string | null;
  recordedAt: string;
};

export type InvoiceDataPdf = {
  merchantBusinessName: string;
  merchantTradeName: string;
  merchantLogoUrl: string | null;
  outletName: string;
  outletAddress: string;
  outletPhone: string | null;
  outletGstin: string | null;
  outletCurrency: string;
  invoiceNumber: string;
  invoiceDate: string;
  serviceMode: string;
  tableName: string | null;
  staffName: string | null;
  customerName: string | null;
  customerMobile: string | null;
  customerEmail: string | null;
  customerGstin: string | null;
  customerAddress: string | null;
  lineItems: InvoiceLineItemPdf[];
  gstSlabByRate: GstSlabByRateRow[];
  subtotal: number;
  totalDiscount: number;
  taxableAmount: number;
  totalTax: number;
  additionalCharges: number;
  additionalChargesTax: number;
  tipAmount: number;
  totalAmount: number;
  amountInWords: string;
  payments: InvoicePaymentRowPdf[] | null;
  receiptFooterText: string | null;
  declarationText: string;
};
