export const INVENTORY_MOVEMENT_LABELS = {
    stock_in: "Stock in",
    adjustment: "Adjustment",
    wastage: "Wastage",
    transfer: "Transfer",
    bom_consumption: "Recipe (order)",
};
export function inventoryMovementLabel(type) {
    return INVENTORY_MOVEMENT_LABELS[type] ?? type;
}
