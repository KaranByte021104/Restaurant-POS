export const INVENTORY_MOVEMENT_LABELS: Record<string, string> = {
  stock_in: "Stock in",
  adjustment: "Adjustment",
  wastage: "Wastage",
  transfer: "Transfer",
  bom_consumption: "Recipe (order)",
};

export function inventoryMovementLabel(type: string) {
  return INVENTORY_MOVEMENT_LABELS[type] ?? type;
}
