export type CategoryTreeNode = {
  id: string;
  name: string;
  colorHex: string | null;
  sortOrder: number;
  isActive: boolean;
  kitchenStation: string | null;
  slaMins: number | null;
  parentId: string | null;
  activeItemCount: number;
  children: CategoryTreeNode[];
};

export function flattenCategoryNames(nodes: CategoryTreeNode[]): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (list: CategoryTreeNode[]) => {
    for (const n of list) {
      map.set(n.id, n.name);
      walk(n.children);
    }
  };
  walk(nodes);
  return map;
}

/** All category ids under this node (including the node). */
export function descendantCategoryIds(node: CategoryTreeNode): Set<string> {
  const out = new Set<string>([node.id]);
  for (const c of node.children) {
    for (const id of descendantCategoryIds(c)) out.add(id);
  }
  return out;
}

/** Find the top-level root that contains `categoryId`, or null. */
export function topLevelRootForCategoryId(roots: CategoryTreeNode[], categoryId: string): CategoryTreeNode | null {
  for (const r of roots) {
    if (descendantCategoryIds(r).has(categoryId)) return r;
  }
  return null;
}
