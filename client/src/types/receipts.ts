export type ReceiptRow = {
  id: string;
  billNumber: string | null;
  createdAt: string;
  billedAt: string | null;
  serviceMode: string;
  customerMobile: string | null;
  paymentModes: string;
  totalAmount: number;
  status: string;
};

export type ReceiptsListResponse = {
  page: number;
  pageSize: number;
  total: number;
  items: ReceiptRow[];
};
