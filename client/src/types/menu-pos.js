export function menuItemNeedsCustomisation(d) {
    if (d.variants.length > 0)
        return true;
    return d.addonGroups.some((g) => g.isRequired || g.minSelect > 0);
}
