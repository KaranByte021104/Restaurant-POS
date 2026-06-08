/** Percent change vs previous period; null when previous is zero. */
export function pctChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (Math.abs(previous) < 1e-9) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
