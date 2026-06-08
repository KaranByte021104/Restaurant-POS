import type { TableStatus } from "../types/tables";

/** Muted light-theme backgrounds for floor tiles and badges (no red). */
export const TABLE_STATUS_STYLES: Record<
  TableStatus,
  { tile: string; badge: string; label: string }
> = {
  available: {
    tile: "bg-card border-border text-primary",
    badge: "bg-surface text-muted border border-border",
    label: "Available",
  },
  occupied: {
    tile: "bg-accent/20 border-accent/40 text-primary",
    badge: "bg-accent/20 text-accent border border-accent/30",
    label: "Occupied",
  },
  reserved: {
    tile: "bg-sky-100/80 border-sky-200 text-sky-950 dark:bg-sky-950/20 dark:border-sky-800 dark:text-sky-100",
    badge: "bg-sky-100 text-sky-900 border border-sky-200",
    label: "Reserved",
  },
  cleaning: {
    tile: "bg-amber-100/90 border-amber-200 text-amber-950 dark:bg-amber-950/25 dark:border-amber-800 dark:text-amber-100",
    badge: "bg-amber-100 text-amber-900 border border-amber-200",
    label: "Cleaning",
  },
};

export const TABLE_TILE_TRANSITION = "transition-[background-color,border-color] duration-300 ease-out";
