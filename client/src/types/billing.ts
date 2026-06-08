import type { BillBreakdown } from "@pos/shared";
import type { OrderDetailResponse } from "./orders";

export type OrderBillPreviewResponse = {
  bill: BillBreakdown;
  discountPolicy: {
    discountRequiresManager: boolean;
    discountManagerThresholdPercent: number;
  };
};

export type FinaliseBillResponse = {
  order: OrderDetailResponse;
  bill: BillBreakdown;
  gstInvoiceNumber: string;
};
