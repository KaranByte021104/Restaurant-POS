export type PaymentMode =
  | "cash"
  | "card"
  | "upi"
  | "wallet"
  | "bnpl"
  | "voucher"
  | "custom";

export type PaymentRefundRow = {
  id: string;
  amount: number;
  refundMode: string;
  reason: string;
  createdAt: string;
};

export type PaymentRecord = {
  id: string;
  orderId: string;
  paymentMode: string;
  status: string;
  amount: number;
  changeReturned: number;
  gatewayReference: string | null;
  customModeName: string | null;
  paidAt: string | null;
  recordedAt: string | null;
  isTip: boolean;
  recordedById: string | null;
  tipAttributedToId: string | null;
  createdAt: string;
  refunds: PaymentRefundRow[];
};

export type OrderPaymentsResponse = {
  orderId: string;
  remainingBalance: number;
  payments: PaymentRecord[];
};

export type RecordPaymentResponse = {
  payment: PaymentRecord;
  orderStatus: string;
};

export type SplitPaymentResponse = {
  payments: PaymentRecord[];
  order: { id: string; status: string; grandTotal: number } | null;
};

export type TipPaymentResponse = {
  payment: PaymentRecord;
};

export type RefundPaymentResponse = {
  refund: {
    id: string;
    paymentId: string;
    amount: number;
    refundMode: string;
    reason: string;
    authorizedById: string | null;
    createdAt: string;
  } | null;
  order: { id: string; status: string; grandTotal: number } | null;
};
