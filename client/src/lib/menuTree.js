export function flattenCategoryNames(nodes) {
    const map = new Map();
    const walk = (list) => {
        for (const n of list) {
            map.set(n.id, n.name);
            walk(n.children);
        }
    };
    walk(nodes);
    return map;
}
/** All category ids under this node (including the node). */
export function descendantCategoryIds(node) {
    const out = new Set([node.id]);
    for (const c of node.children) {
        for (const id of descendantCategoryIds(c))
            out.add(id);
    }
    return out;
}
/** Find the top-level root that contains `categoryId`, or null. */
export function topLevelRootForCategoryId(roots, categoryId) {
    for (const r of roots) {
        if (descendantCategoryIds(r).has(categoryId))
            return r;
    }
    return null;
}
