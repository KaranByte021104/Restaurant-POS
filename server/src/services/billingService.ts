import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import type {
  BillAdditionalChargeOption,
  BillAdditionalChargeRow,
  BillBreakdown,
  BillLineBreakdown,
  BillLineTaxMode,
  GstSlabSummaryRow,
} from "@pos/shared";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { divHalfUp, fromPaise, percentToBasisPoints, toPaise } from "../utils/money.js";
import { getMerchantDefaultActiveTaxGroup } from "./taxGroupDefaults.js";

function gstStateCode(gstin: string | null | undefined): string | null {
  if (!gstin || gstin.length < 2) return null;
  if (!/\d/.test(gstin[0]!) || !/\d/.test(gstin[1]!)) return null;
  return gstin.slice(0, 2);
}

export function isInterState(
  outletGstin: string | null | undefined,
  customerGstin: string | null | undefined,
): boolean {
  const o = gstStateCode(outletGstin);
  const c = gstStateCode(customerGstin);
  if (!o || !c) return false;
  return o !== c;
}

/** GST invoice treatment: IGST when outlet vs customer state codes differ and both GSTINs present. */
export function deriveInvoiceType(
  outletGstin: string | null | undefined,
  customerGstin: string | null | undefined,
): "intra_state" | "inter_state" {
  return isInterState(outletGstin, customerGstin) ? "inter_state" : "intra_state";
}

function taxOnTaxableExclusive(
  taxablePaise: bigint,
  cgstBp: bigint,
  sgstBp: bigint,
  igstBp: bigint,
  cessBp: bigint,
  inter: boolean,
): { cgst: bigint; sgst: bigint; igst: bigint; cess: bigint } {
  if (inter) {
    const igst = divHalfUp(taxablePaise * igstBp, 10000n);
    const cess = divHalfUp(taxablePaise * cessBp, 10000n);
    return { cgst: 0n, sgst: 0n, igst, cess };
  }
  const cgst = divHalfUp(taxablePaise * cgstBp, 10000n);
  const sgst = divHalfUp(taxablePaise * sgstBp, 10000n);
  const cess = divHalfUp(taxablePaise * cessBp, 10000n);
  return { cgst, sgst, igst: 0n, cess };
}

/** Inclusive gross G: extract taxable + taxes. combinedBp = cgst+sgst+igst+cess (only non-zero branch). */
function splitInclusiveGross(
  grossPaise: bigint,
  cgstBp: bigint,
  sgstBp: bigint,
  igstBp: bigint,
  cessBp: bigint,
  inter: boolean,
): { taxable: bigint; cgst: bigint; sgst: bigint; igst: bigint; cess: bigint } {
  const gstBp = inter ? igstBp : cgstBp + sgstBp;
  const totalBp = gstBp + cessBp;
  if (totalBp === 0n) {
    return { taxable: grossPaise, cgst: 0n, sgst: 0n, igst: 0n, cess: 0n };
  }
  const taxable = divHalfUp(grossPaise * 10000n, 10000n + totalBp);
  const totalTax = grossPaise - taxable;
  const cess = divHalfUp(taxable * cessBp, 10000n);
  const gstPool = totalTax - cess;
  if (inter) {
    return { taxable, cgst: 0n, sgst: 0n, igst: gstPool, cess };
  }
  const poolBp = cgstBp + sgstBp;
  if (poolBp === 0n) {
    return { taxable, cgst: 0n, sgst: 0n, igst: 0n, cess };
  }
  const cgst = divHalfUp(gstPool * cgstBp, poolBp);
  const sgst = gstPool - cgst;
  return { taxable, cgst, sgst, igst: 0n, cess };
}

function distributeOrderDiscount(
  weights: bigint[],
  totalDiscountPaise: bigint,
): bigint[] {
  if (weights.length === 0) return [];
  const sumW = weights.reduce((a, b) => a + b, 0n);
  const out = weights.map(() => 0n);
  if (sumW === 0n) {
    const each = divHalfUp(totalDiscountPaise, BigInt(weights.length));
    let rem = totalDiscountPaise - each * BigInt(weights.length);
    for (let i = 0; i < weights.length; i++) {
      out[i] = each + (rem > 0n ? 1n : 0n);
      if (rem > 0n) rem -= 1n;
    }
    return out;
  }
  let allocated = 0n;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]!;
    const share = divHalfUp(totalDiscountPaise * w, sumW);
    out[i] = share;
    allocated += share;
  }
  let diff = totalDiscountPaise - allocated;
  let maxI = 0;
  for (let i = 1; i < weights.length; i++) {
    if (weights[i]! > weights[maxI]!) maxI = i;
  }
  out[maxI] = out[maxI]! + diff;
  return out;
}

/**
 * Split order-level discount across lines without exceeding (lineSubtotal − item-level discount) on any line.
 * Handles stacked item + order discounts and the legacy equal-split path when net line weights are all zero.
 */
function assignOrderLevelDiscountShares(
  lines: Array<{ lineSubtotalPaise: bigint; itemDiscPaise: bigint }>,
  orderLevelDiscountPaise: bigint,
): bigint[] {
  const n = lines.length;
  const shares = Array.from({ length: n }, () => 0n);
  let remaining = orderLevelDiscountPaise;

  while (remaining > 0n) {
    const caps = lines.map((l, i) => {
      const room = l.lineSubtotalPaise - l.itemDiscPaise - (shares[i] ?? 0n);
      return room > 0n ? room : 0n;
    });
    const sumCap = caps.reduce((a, b) => a + b, 0n);
    if (sumCap === 0n) break;

    const chunk = remaining > sumCap ? sumCap : remaining;
    const raw = distributeOrderDiscount(caps, chunk);
    let used = 0n;
    for (let i = 0; i < n; i++) {
      let a = raw[i] ?? 0n;
      const cap = caps[i] ?? 0n;
      if (a > cap) a = cap;
      shares[i] = (shares[i] ?? 0n) + a;
      used += a;
    }
    remaining -= used;
    if (used === 0n) break;
  }

  return shares;
}

function chargeAppliesToOrder(
  c: { appliesToDineIn: boolean; appliesToTakeaway: boolean; appliesToDelivery: boolean },
  orderType: string,
): boolean {
  if (orderType === "dine_in") return c.appliesToDineIn;
  if (orderType === "takeaway") return c.appliesToTakeaway;
  if (orderType === "delivery") return c.appliesToDelivery;
  return false;
}

/** Updated Sprint 15 — outlet preferences are loaded via `getOutletPreferences` in callers (e.g. order-billing), not embedded on `order.outlet`. */
export async function computeBillBreakdown(
  app: FastifyInstance,
  params: { orderId: string; outletId: string; tipAmountPaise?: bigint },
): Promise<BillBreakdown> {
  const prisma = app.prisma;
  const { orderId, outletId } = params;
  const tipPaise = params.tipAmountPaise ?? 0n;
  if (tipPaise < 0n) throw new ValidationError("tipAmount cannot be negative.");

  const order = await prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    include: {
      items: {
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        include: {
          menuItem: { include: { taxGroup: true } },
          menuVariant: true,
          addons: { where: { isActive: true }, include: { addonOption: true } },
        },
      },
      discounts: { where: { isActive: true } },
      customer: true,
      outlet: true,
      orderCharges: true,
    },
  });

  if (!order) throw new NotFoundError("Order not found");

  if (order.status === "cancelled") {
    throw new ValidationError("Cannot compute bill for a cancelled order.");
  }

  const additionalCharges = await prisma.additionalCharge.findMany({
    // Updated Sprint 14 — respect toggled-off charges at billing time.
    where: { outletId, isActive: true },
    include: { taxGroup: true },
    orderBy: { sortOrder: "asc" },
  });

  const defaultTaxGroup = await getMerchantDefaultActiveTaxGroup(prisma, order.outlet.merchantId);

  const inter = isInterState(order.outlet.gstin, order.customer?.gstin);

  type LineAcc = {
    itemId: string;
    name: string;
    qty: number;
    lineSubtotalPaise: bigint;
    itemDiscPaise: bigint;
    orderDiscPaise: bigint;
    taxGroup: (typeof order.items)[0]["menuItem"]["taxGroup"];
  };

  const linesAcc: LineAcc[] = [];

  for (const it of order.items) {
    const lineSubtotalPaise = toPaise(it.lineTotal);
    const name = it.menuItem.name;
    linesAcc.push({
      itemId: it.id,
      name,
      qty: it.quantity,
      lineSubtotalPaise,
      itemDiscPaise: 0n,
      orderDiscPaise: 0n,
      taxGroup: it.menuItem.taxGroup,
    });
  }

  const byItemId = new Map(linesAcc.map((l) => [l.itemId, l]));

  let orderLevelDiscountPaise = 0n;

  for (const d of order.discounts) {
    const ap = toPaise(d.amount);
    if (d.scope === "item_level" && d.orderItemId) {
      const row = byItemId.get(d.orderItemId);
      if (row) {
        row.itemDiscPaise += ap;
      }
    } else {
      orderLevelDiscountPaise += ap;
    }
  }

  /** Stacked promos / manual discounts must not exceed line subtotal for billing math. */
  for (const l of linesAcc) {
    if (l.itemDiscPaise > l.lineSubtotalPaise) {
      l.itemDiscPaise = l.lineSubtotalPaise;
    }
  }
  const itemLevelDiscountSumPaise = linesAcc.reduce((s, l) => s + l.itemDiscPaise, 0n);

  const shares = assignOrderLevelDiscountShares(linesAcc, orderLevelDiscountPaise);
  linesAcc.forEach((l, i) => {
    l.orderDiscPaise = shares[i] ?? 0n;
  });

  const lineBreakdowns: BillLineBreakdown[] = [];
  const slabMap = new Map<string, { cgst: bigint; sgst: bigint; igst: bigint; cess: bigint; taxable: bigint }>();

  let totalTaxablePaise = 0n;
  let totalItemTaxPaise = 0n;

  for (const l of linesAcc) {
    const discountedTaxablePaise = l.lineSubtotalPaise - l.itemDiscPaise - l.orderDiscPaise;
    if (discountedTaxablePaise < 0n) {
      throw new ValidationError("Discounts exceed line total for an item.");
    }

    const tg = l.taxGroup?.isActive ? l.taxGroup : defaultTaxGroup;
    let cgst = 0n;
    let sgst = 0n;
    let igst = 0n;
    let cess = 0n;
    let taxableForLine = discountedTaxablePaise;
    let taxMode: BillLineTaxMode = "none";

    if (tg && tg.isActive) {
      const cgstBp = percentToBasisPoints(tg.cgstRate);
      const sgstBp = percentToBasisPoints(tg.sgstRate);
      const igstBp = percentToBasisPoints(tg.igstRate);
      const cessBp = percentToBasisPoints(tg.cessRate);

      if (tg.isInclusive) {
        const split = splitInclusiveGross(discountedTaxablePaise, cgstBp, sgstBp, igstBp, cessBp, inter);
        taxableForLine = split.taxable;
        cgst = split.cgst;
        sgst = split.sgst;
        igst = split.igst;
        cess = split.cess;
      } else {
        const t = taxOnTaxableExclusive(discountedTaxablePaise, cgstBp, sgstBp, igstBp, cessBp, inter);
        cgst = t.cgst;
        sgst = t.sgst;
        igst = t.igst;
        cess = t.cess;
        taxableForLine = discountedTaxablePaise;
      }
      taxMode = inter ? "igst" : "cgst_sgst";
    }

    const lineTax = cgst + sgst + igst + cess;
    totalTaxablePaise += taxableForLine;
    totalItemTaxPaise += lineTax;

    const lineTotalWithTax = fromPaise(taxableForLine + lineTax);

    lineBreakdowns.push({
      orderItemId: l.itemId,
      menuItemName: l.name,
      quantity: l.qty,
      lineSubtotal: fromPaise(l.lineSubtotalPaise),
      itemDiscountAmount: fromPaise(l.itemDiscPaise),
      orderDiscountShare: fromPaise(l.orderDiscPaise),
      taxableAmount: fromPaise(taxableForLine),
      taxMode,
      cgstAmount: fromPaise(cgst),
      sgstAmount: fromPaise(sgst),
      igstAmount: fromPaise(igst),
      cessAmount: fromPaise(cess),
      lineTotalWithTax,
    });

    if (tg && tg.isActive) {
      const label = inter
        ? `IGST ${tg.igstRate}%`
        : `GST ${new Prisma.Decimal(tg.cgstRate).add(new Prisma.Decimal(tg.sgstRate)).toString()}%`;
      const cur = slabMap.get(label) ?? { cgst: 0n, sgst: 0n, igst: 0n, cess: 0n, taxable: 0n };
      cur.cgst += cgst;
      cur.sgst += sgst;
      cur.igst += igst;
      cur.cess += cess;
      cur.taxable += taxableForLine;
      slabMap.set(label, cur);
    }
  }

  const subtotalPaise = linesAcc.reduce((s, l) => s + l.lineSubtotalPaise, 0n);
  const allocatedOrderDiscPaise = linesAcc.reduce((s, l) => s + l.orderDiscPaise, 0n);
  const discountPaise = itemLevelDiscountSumPaise + allocatedOrderDiscPaise;

  const chargeOverride = new Map(order.orderCharges.map((c) => [c.additionalChargeId, c]));

  const chargeRows: BillAdditionalChargeRow[] = [];
  const additionalChargeOptions: BillAdditionalChargeOption[] = [];
  let chargesPaise = 0n;
  let chargesTaxPaise = 0n;

  const baseForCharges = totalTaxablePaise;

  for (const ch of additionalCharges) {
    if (!chargeAppliesToOrder(ch, order.orderType)) continue;
    const ov = chargeOverride.get(ch.id);
    const isApplied = ov === undefined ? true : ov.isApplied;

    let amtPaise = 0n;
    if (ch.amountType === "flat") {
      amtPaise = toPaise(ch.value);
    } else {
      const pctBp = percentToBasisPoints(ch.value);
      amtPaise = divHalfUp(baseForCharges * pctBp, 10000n);
    }

    let chTax = 0n;
    if (ch.isTaxable && ch.taxGroup && ch.taxGroup.isActive) {
      const tg = ch.taxGroup;
      const cgstBp = percentToBasisPoints(tg.cgstRate);
      const sgstBp = percentToBasisPoints(tg.sgstRate);
      const igstBp = percentToBasisPoints(tg.igstRate);
      const cessBp = percentToBasisPoints(tg.cessRate);
      if (tg.isInclusive) {
        const split = splitInclusiveGross(amtPaise, cgstBp, sgstBp, igstBp, cessBp, inter);
        chTax = split.cgst + split.sgst + split.igst + split.cess;
      } else {
        const t = taxOnTaxableExclusive(amtPaise, cgstBp, sgstBp, igstBp, cessBp, inter);
        chTax = t.cgst + t.sgst + t.igst + t.cess;
      }
    }

    additionalChargeOptions.push({
      chargeId: ch.id,
      name: ch.name,
      isApplied,
      amountIfApplied: fromPaise(amtPaise),
      taxIfApplied: fromPaise(chTax),
      isTaxable: ch.isTaxable,
    });

    if (isApplied) {
      chargesPaise += amtPaise;
      chargesTaxPaise += chTax;
      chargeRows.push({
        chargeId: ch.id,
        name: ch.name,
        amount: fromPaise(amtPaise),
        taxAmount: fromPaise(chTax),
        isTaxable: ch.isTaxable,
      });
    }
  }

  const totalAmountPaise = totalTaxablePaise + totalItemTaxPaise + chargesPaise + chargesTaxPaise + tipPaise;

  const gstSlabSummary: GstSlabSummaryRow[] = [...slabMap.entries()].map(([slabLabel, v]) => ({
    slabLabel,
    cgst: fromPaise(v.cgst),
    sgst: fromPaise(v.sgst),
    igst: fromPaise(v.igst),
    cess: fromPaise(v.cess),
    taxableAmount: fromPaise(v.taxable),
  }));

  return {
    subtotal: fromPaise(subtotalPaise),
    discountAmount: fromPaise(discountPaise),
    taxableAmount: fromPaise(totalTaxablePaise),
    taxAmount: fromPaise(totalItemTaxPaise),
    additionalCharges: fromPaise(chargesPaise),
    additionalChargesTax: fromPaise(chargesTaxPaise),
    tipAmount: fromPaise(tipPaise),
    totalAmount: fromPaise(totalAmountPaise),
    lines: lineBreakdowns,
    gstSlabSummary,
    additionalChargeLines: chargeRows,
    additionalChargeOptions,
  };
}

/** Counts toward order balance (excludes tips). Cash: amount tendered minus change; minus refunds on that payment. */
const SETTLED_PAYMENT_STATUSES: PaymentStatus[] = [PaymentStatus.paid, PaymentStatus.completed];

export function paymentNetCreditTowardOrderPaise(p: {
  method: PaymentMethod;
  amount: Prisma.Decimal;
  changeReturned: Prisma.Decimal;
  refunds?: { amount: Prisma.Decimal }[];
}): bigint {
  const tenderPaise = toPaise(p.amount);
  const changePaise: bigint = p.method === "cash" ? toPaise(p.changeReturned) : 0n;
  const towardOrder: bigint = tenderPaise - changePaise;
  const refundedPaise = (p.refunds ?? []).reduce<bigint>((s, r) => s + toPaise(r.amount), 0n);
  return towardOrder - refundedPaise;
}

/**
 * Remaining unpaid balance for a billed order: `grandTotal` minus net non-tip payments (after refunds).
 * Call from payment flows; do not duplicate this logic in routes.
 */
type PaymentBalanceDb = Pick<PrismaClient, "order" | "payment">;

export async function getOrderRemainingBalancePaise(
  prisma: PaymentBalanceDb,
  orderId: string,
): Promise<{ remainingPaise: bigint; grandTotalPaise: bigint }> {
  const order = await prisma.order.findFirst({
    where: { id: orderId, isActive: true },
    select: { grandTotal: true },
  });
  if (!order) throw new NotFoundError("Order not found");

  const grandTotalPaise = toPaise(order.grandTotal);
  const payments = await prisma.payment.findMany({
    where: {
      orderId,
      isActive: true,
      isTip: false,
      status: { in: SETTLED_PAYMENT_STATUSES },
    },
    select: {
      method: true,
      amount: true,
      changeReturned: true,
      refunds: { where: { isActive: true }, select: { amount: true } },
    },
  });

  let net = 0n;
  for (const p of payments) {
    net += paymentNetCreditTowardOrderPaise(p);
  }

  return { remainingPaise: grandTotalPaise - net, grandTotalPaise };
}
