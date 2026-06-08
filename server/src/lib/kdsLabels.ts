export function tableNameOrModeFromOrder(order: {
  orderType: string;
  table: { name: string } | null;
}): string {
  if (order.orderType === "dine_in") return order.table?.name?.trim() || "Table";
  if (order.orderType === "takeaway") return "Takeaway";
  return "Delivery";
}
