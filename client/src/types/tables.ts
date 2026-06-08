export type TableStatus = "available" | "occupied" | "reserved" | "cleaning";
export type TableShape = "rectangle" | "circle";

export type TableActiveOrder = {
  orderId: string;
  orderStatus: string;
  itemCount: number;
  totalAmount: number;
  createdAt: string;
  staffName: string | null;
};

export type TableRow = {
  id: string;
  tableName: string;
  section: string | null;
  capacity: number;
  status: TableStatus;
  shape: TableShape;
  posX: number;
  posY: number;
  activeOrder: TableActiveOrder | null;
};
