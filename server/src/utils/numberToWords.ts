const ones = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigitsUnder100(n: number): string {
  if (n < 20) return ones[n] ?? "";
  const t = Math.floor(n / 10);
  const o = n % 10;
  const tp = tens[t] ?? "";
  if (o === 0) return tp;
  return `${tp} ${ones[o]}`.trim();
}

/** Converts 0–99 into words (Indian grouping uses this for Crore/Lakh/Thousand/Hundred slots). */
function chunkToWords(n: number): string {
  if (n === 0) return "";
  if (n < 100) return twoDigitsUnder100(n);
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [`${ones[h]} Hundred`];
  if (rem > 0) parts.push(twoDigitsUnder100(rem));
  return parts.join(" ").trim();
}

/**
 * Indian-style amount in words (lakhs / crores). `currency` INR → prefix "Rupees", suffix "Only.".
 * `amount` is in major units (e.g. rupees); paise from up to two decimal places.
 */
export function numberToWords(amount: number, currency: string): string {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("numberToWords: amount must be a non-negative finite number");
  }
  const cur = currency.trim().toUpperCase();
  const rupees = Math.floor(amount + 1e-9);
  const paise = Math.round((amount - rupees) * 100 + 1e-9) % 100;

  if (rupees === 0 && paise === 0) {
    return cur === "INR" ? "Rupees Zero Only." : `Zero ${cur} Only.`;
  }

  const parts: string[] = [];

  let n = rupees;
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = n;

  if (crore > 0) parts.push(`${chunkToWords(crore)} Crore`.trim());
  if (lakh > 0) parts.push(`${chunkToWords(lakh)} Lakh`.trim());
  if (thousand > 0) parts.push(`${chunkToWords(thousand)} Thousand`.trim());
  if (hundred > 0) parts.push(chunkToWords(hundred));

  let core = parts.filter(Boolean).join(" ").trim();
  if (!core) core = "";

  const prefix = cur === "INR" ? "Rupees" : cur;
  let body = core || (rupees === 0 ? "" : "Zero");

  if (paise > 0) {
    const pWords = twoDigitsUnder100(paise) || String(paise);
    if (body) body = `${body} and ${pWords} Paise`;
    else body = `${pWords} Paise`;
  }

  const head = cur === "INR" ? `${prefix} ${body}`.trim() : `${prefix} ${body}`.trim();
  return `${head} Only.`.replace(/\s+/g, " ").trim();
}
