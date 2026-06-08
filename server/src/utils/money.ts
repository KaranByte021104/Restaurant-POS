import { Prisma } from "@prisma/client";

/** Convert rupee decimal to paise (integer). Half-up at 2 dp. */
export function toPaise(amount: Prisma.Decimal | number | string): bigint {
  const d = typeof amount === "string" ? new Prisma.Decimal(amount) : new Prisma.Decimal(amount);
  const times100 = d.mul(100);
  const n = times100.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  return BigInt(n.toString());
}

export function fromPaise(paise: bigint): number {
  return Number(paise) / 100;
}

/** Half-up divide: (num + den/2) / den for positive integers */
export function divHalfUp(num: bigint, den: bigint): bigint {
  if (den === 0n) return 0n;
  const sign = num < 0n ? -1n : 1n;
  const a = num < 0n ? -num : num;
  const q = (a + den / 2n) / den;
  return sign * q;
}

/** basis points: 500 = 5.00% */
export function percentToBasisPoints(percent: Prisma.Decimal | number): bigint {
  const d = new Prisma.Decimal(percent);
  const bp = d.mul(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  return BigInt(bp.toString());
}
