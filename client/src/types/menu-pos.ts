export type MenuItemDetailPos = {
  id: string;
  name: string;
  imageUrl?: string | null;
  basePrice: number;
  /** Menu toggle (Products); ordering allowed when true. */
  isAvailable?: boolean;
  isAvailableNow: boolean;
  variants: Array<{ id: string; name: string; price: number }>;
  addonGroups: Array<{
    id: string;
    name: string;
    selectionType: string;
    minSelect: number;
    maxSelect: number;
    isRequired: boolean;
    items: Array<{ id: string; name: string; price: number }>;
  }>;
};

export function menuItemNeedsCustomisation(d: MenuItemDetailPos): boolean {
  if (d.variants.length > 0) return true;
  return d.addonGroups.some((g) => g.isRequired || g.minSelect > 0);
}
