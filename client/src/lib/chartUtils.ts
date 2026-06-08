/**
 * For pie charts: keep the top (maxSlices - 1) entries by value and merge the rest into "Other".
 */
export function groupSmallSlices<T extends { name: string; value: number }>(
  data: T[],
  maxSlices: number,
  otherLabel = "Other",
): { name: string; value: number }[] {
  if (data.length <= maxSlices) {
    return data.map((d) => ({ name: d.name, value: d.value }));
  }
  const sorted = [...data].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, maxSlices - 1);
  const tail = sorted.slice(maxSlices - 1);
  const otherSum = tail.reduce((s, x) => s + x.value, 0);
  return [...head.map((d) => ({ name: d.name, value: d.value })), { name: otherLabel, value: otherSum }];
}
