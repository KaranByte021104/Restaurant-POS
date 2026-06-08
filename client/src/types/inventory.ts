export type InventoryItemRow = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  currentStock: number;
  reorderThreshold: number;
  trackExpiry: boolean;
  expiryAlertDays: number;
  valuationMethod: string;
  category: string | null;
  isLowStock: boolean;
  nearestExpiryDate: string | null;
  isExpiringSoon: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type InventoryBatchRow = {
  id: string;
  quantityReceived: number;
  quantityRemaining: number;
  unitCost: number;
  expiryDate: string | null;
  supplierName: string | null;
  purchaseOrderNumber: string | null;
  receivedAt: string;
};

export type InventoryMovementRow = {
  id: string;
  movementType: string;
  movementLabel?: string;
  quantity: number;
  staffName: string | null;
  notes?: string | null;
  reason?: string | null;
  referenceType: string | null;
  referenceId: string | null;
  recordedAt: string;
};

export type InventoryItemDetail = InventoryItemRow & {
  batches: InventoryBatchRow[];
  movements: InventoryMovementRow[];
};

export type InventoryMovementsListResponse = {
  page: number;
  pageSize: number;
  total: number;
  items: Array<{
    id: string;
    itemName: string;
    movementType: string;
    movementLabel: string;
    quantity: number;
    staffName: string | null;
    notes: string | null;
    referenceType: string | null;
    referenceId: string | null;
    recordedAt: string;
  }>;
};

export type InventoryAlertsResponse = {
  lowStockAlerts: Array<{
    inventoryItemId: string;
    name: string;
    currentStock: number;
    reorderThreshold: number;
  }>;
  expiryAlerts: Array<{
    inventoryItemId: string;
    name: string;
    batchId: string;
    expiryDate: string;
    quantityRemaining: number;
  }>;
};

export type RecipeBomLine = {
  inventoryItemId: string;
  name: string;
  quantityPerServing: number;
  unit: string;
};

export type RecipeCostingRow = {
  menuItemId: string;
  name: string;
  category: string | null;
  sellingPrice: number;
  computedCost: number;
  grossMarginRupee: number;
  grossMarginPercent: number | null;
};

export type SupplierRow = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address?: string | null;
  gstin: string | null;
  paymentTerms: string | null;
  activeOrderCount: number;
  createdAt: string;
};

export type SupplierDetailResponse = {
  id: string;
  isActive: boolean;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
  paymentTerms: string | null;
  createdAt: string;
  purchaseOrders: Array<{
    id: string;
    poNumber: string;
    status: string;
    totalAmount: number;
    expectedDeliveryDate: string | null;
    createdAt: string;
  }>;
};

export type PurchaseOrderListRow = {
  id: string;
  poNumber: string;
  supplierName: string;
  statusBadge: { status: string; label: string };
  expectedDeliveryDate: string | null;
  totalAmount: number;
  itemCount: number;
  createdAt: string;
};

export type PurchaseOrdersListResponse = {
  page: number;
  pageSize: number;
  total: number;
  items: PurchaseOrderListRow[];
};

export type PurchaseOrderDetailResponse = {
  id: string;
  poNumber: string;
  status: string;
  statusBadge: { status: string; label: string };
  expectedDeliveryDate: string | null;
  notes: string | null;
  totalAmount: number;
  createdAt: string;
  supplier: {
    id: string;
    name: string;
    contactName: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    gstin: string | null;
    paymentTerms: string | null;
  };
  lineItems: Array<{
    id: string;
    inventoryItemId: string;
    itemName: string;
    unit: string;
    quantityOrdered: number;
    quantityReceived: number;
    unitCost: number;
  }>;
  receiptHistory: Array<{
    batchId: string;
    inventoryItemId: string;
    itemName: string;
    quantityReceived: number;
    unitCost: number;
    expiryDate: string | null;
    receivedAt: string;
    receivedByName: string | null;
  }>;
};

export type PettyCashRow = {
  id: string;
  amount: number;
  category: string;
  description: string;
  paidBy: string;
  paidByName: string | null;
  receiptReference: string | null;
  recordedAt: string;
};

export type PettyCashListResponse = {
  page: number;
  pageSize: number;
  total: number;
  items: PettyCashRow[];
};

export type ExpiryReportResponse = {
  asOf: string;
  horizonDays: number;
  items: Array<{
    inventoryItemId: string;
    itemName: string;
    quantityAtRisk: number;
    estimatedCostExposure: number;
    batches: Array<{
      batchId: string;
      expiryDate: string;
      quantityRemaining: number;
      unitCost: number;
      lineExposure: number;
    }>;
  }>;
};
