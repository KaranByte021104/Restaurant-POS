/** Indian GST slabs (total rate %) allowed when configuring tax groups. */
export const VALID_GST_SLABS = [0, 5, 12, 18, 28] as const;

export type ValidGstSlab = (typeof VALID_GST_SLABS)[number];

export function isValidGstSlab(rate: number): rate is ValidGstSlab {
  return (VALID_GST_SLABS as readonly number[]).includes(rate);
}
