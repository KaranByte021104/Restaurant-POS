import type { TableShape } from "../types/tables";

/** Pixels per grid step — must match editor and live floor plan. */
export const FLOOR_GRID_UNIT_PX = 40;

export const FLOOR_TILE_WIDTH_RECT = 112;
export const FLOOR_TILE_HEIGHT_RECT = 116;
/** Diameter for circular tables (matches visual weight of rectangle tiles). */
export const FLOOR_TILE_DIAMETER_CIRCLE = 112;

export type FloorTileBox = {
  w: number;
  h: number;
  borderRadius: string;
  isCircle: boolean;
};

export function getFloorTileBox(shape: TableShape): FloorTileBox {
  if (shape === "circle") {
    const d = FLOOR_TILE_DIAMETER_CIRCLE;
    return { w: d, h: d, borderRadius: "50%", isCircle: true };
  }
  return {
    w: FLOOR_TILE_WIDTH_RECT,
    h: FLOOR_TILE_HEIGHT_RECT,
    borderRadius: "0.75rem",
    isCircle: false,
  };
}

/** Minimum canvas size so all tables fit (grid coords × px + tile extent). */
export function computeFloorCanvasSize(
  tables: Array<{ posX: number; posY: number; shape: TableShape }>,
  paddingPx = 24,
): { minWidth: number; minHeight: number } {
  const g = FLOOR_GRID_UNIT_PX;
  let maxR = 0;
  let maxB = 0;
  for (const t of tables) {
    const { w, h } = getFloorTileBox(t.shape);
    maxR = Math.max(maxR, t.posX * g + w);
    maxB = Math.max(maxB, t.posY * g + h);
  }
  return {
    minWidth: Math.max(360, maxR + paddingPx),
    minHeight: Math.max(520, maxB + paddingPx),
  };
}
