export type CustomerListRow = {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  loyaltyTier?: string;
  loyaltyPoints?: number;
  loyaltyTierColor?: string | null;
  totalSpend: number;
  totalOrders: number;
  lastSeenAt: string | null;
  noShowCount: number;
  createdAt?: string | null;
};

export type CustomersListResponse = {
  data: CustomerListRow[];
  page: number;
  pageSize: number;
  total: number;
};

export type CustomerSearchRow = {
  id: string;
  name: string;
  mobile: string;
  loyaltyPoints?: number;
  loyaltyTier?: string;
  loyaltyTierColor?: string | null;
};

export type CustomerDetailResponse = {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  birthday: string | null;
  anniversary: string | null;
  address: string | null;
  loyaltyTier?: string;
  loyaltyPoints?: number;
  currentTier?: {
    tierName: string;
    tierOrder: number;
    minSpend: number;
    maxSpend: number | null;
    colorHex: string | null;
  };
  nextTier?: {
    tierName: string;
    tierOrder: number;
    minSpend: number;
    maxSpend: number | null;
    colorHex: string | null;
  } | null;
  tierProgressPercent?: number;
  spendToNextTier?: number;
  totalSpend: number;
  totalOrders: number;
  lastSeenAt: string | null;
  noShowCount: number;
  lifetimeValue: number;
  averageOrderValue: number;
  daysSinceLastVisit: number | null;
  favouriteItem: { name: string; qty: number } | null;
  recentOrders: Array<{ id: string; orderNo: number; status: string; grandTotal: number; createdAt: string }>;
  recentReservations: Array<{
    id: string;
    reservationDate: string | null;
    reservationTime: string;
    status: string;
    partySize: number;
  }>;
  loyaltyTransactions?: Array<{
    id: string;
    transactionType: string;
    points: number;
    description: string;
    createdAt: string;
    orderId: string | null;
  }>;
};
