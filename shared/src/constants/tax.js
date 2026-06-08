/** Indian GST slabs (total rate %) allowed when configuring tax groups. */
export const VALID_GST_SLABS = [0, 5, 12, 18, 28];
export function isValidGstSlab(rate) {
    return VALID_GST_SLABS.includes(rate);
}
