const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Display rupee amounts as `₹1,234.50` (Indian grouping). */
export function formatCurrency(amount: number): string {
  return inrFormatter.format(amount);
}

const intInr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Whole numbers with Indian grouping (metrics, counts). */
export function formatCompactInt(amount: number): string {
  return intInr.format(amount);
}
