/** Matches `GET /kitchen/orders/:id/kot` (Sprint 18 backend). */
export type KotPrintData = {
  kotNumber: string;
  orderId: string;
  tableNameOrMode: string;
  serviceMode: string;
  createdAt: string;
  firedAt: string;
  station: string | null;
  outletName: string;
  items: Array<{
    itemName: string;
    variantName: string | null;
    addons: string | null;
    quantity: number;
    notes: string | null;
    course: string | null;
  }>;
};
