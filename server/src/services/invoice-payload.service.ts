import type { PaymentMethod, PaymentStatus } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { computeBillBreakdown } from "./billingService.js";
import { getOutletPreferences } from "./preferences.service.js";
import { toPaise } from "../utils/money.js";
import { numberToWords } from "../utils/numberToWords.js";
import { gstSlabSummaryToByRate } from "../utils/gstSlabByRate.js";

function formatAddressBlock(o: {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
}): string {
  const lines = [o.addressLine1, o.addressLine2, o.city, o.state, o.postalCode].filter(
    (x) => x && String(x).trim(),
  ) as string[];
  return lines.join("\n");
}

function formatInvoiceDateInTimezone(iso: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(iso);
}

function serviceModeLabel(orderType: string): string {
  if (orderType === "dine_in") return "Dine-in";
  if (orderType === "takeaway") return "Takeaway";
  if (orderType === "delivery") return "Delivery";
  return orderType;
}

function paymentModeLabel(p: { method: PaymentMethod; customModeName: string | null }): string {
  if (p.method === "custom" && p.customModeName?.trim()) return p.customModeName.trim();
  const map: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    upi: "UPI",
    wallet: "Wallet",
    bnpl: "BNPL",
    voucher: "Voucher",
    custom: "Custom",
  };
  return map[p.method] ?? p.method;
}

const INVOICE_PAYMENT_STATUSES: PaymentStatus[] = ["paid", "completed"];

/**
 * Full GST invoice JSON for React-PDF / clients (Sprint 18). Caller must ensure order is billed.
 */
export async function buildInvoicePayloadJson(app: FastifyInstance, outletId: string, orderId: string) {
  const order = await app.prisma.order.findFirst({
    where: { id: orderId, outletId, isActive: true },
    include: {
      outlet: { include: { merchant: true } },
      table: { select: { name: true } },
      staff: { select: { fullName: true } },
      customer: true,
      items: {
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        include: {
          menuItem: { include: { taxGroup: true } },
          menuVariant: true,
          addons: { where: { isActive: true }, include: { addonOption: true } },
        },
      },
      payments: {
        where: { isActive: true, isTip: false, status: { in: INVOICE_PAYMENT_STATUSES } },
        orderBy: { recordedAt: "asc" },
      },
    },
  });
  if (!order) throw new NotFoundError("Order not found");
  if (!order.gstInvoiceNumber) throw new ValidationError("Order has not been billed yet.");

  const bill = await computeBillBreakdown(app, {
    orderId,
    outletId,
    tipAmountPaise: toPaise(Number(order.tipAmount)),
  });

  const lineByItemId = new Map(bill.lines.map((l) => [l.orderItemId, l]));
  const o = order.outlet;
  const m = o.merchant;
  const prefs = await getOutletPreferences(app, outletId);

  const byRate = gstSlabSummaryToByRate(bill.gstSlabSummary);

  const amountInWords = numberToWords(bill.totalAmount, o.currency || "INR");

  const payments =
    order.payments.length > 0
      ? order.payments.map((p) => ({
          paymentMode: paymentModeLabel(p),
          amount: Number(p.amount),
          gatewayReference: p.referenceId,
          recordedAt: (p.recordedAt ?? p.paidAt ?? p.createdAt).toISOString(),
        }))
      : null;

  const lineItems = order.items.map((it) => {
    const br = lineByItemId.get(it.id);
    const tg = it.menuItem.taxGroup;
    const hsnFromGroup = tg?.hsnCode?.trim() || null;
    const hsnFromItem = it.menuItem.hsnCode?.trim() || null;
    const hsnCode = hsnFromGroup || hsnFromItem;
    const cgstRate = tg ? Number(tg.cgstRate) : 0;
    const sgstRate = tg ? Number(tg.sgstRate) : 0;
    const igstRate = tg ? Number(tg.igstRate) : 0;
    return {
      itemName: it.menuItem.name,
      variantName: it.menuVariant?.name ?? null,
      addons: it.addons.map((a) => a.addonOption.name).join(", ") || null,
      quantity: it.quantity,
      unitPrice: Number(it.unitPrice),
      discountAmount: Number(it.discountAmount) + Number(it.promoDiscountAmount),
      taxableAmount: br?.taxableAmount ?? 0,
      cgstRate,
      sgstRate,
      igstRate,
      cgstAmount: br?.cgstAmount ?? 0,
      sgstAmount: br?.sgstAmount ?? 0,
      igstAmount: br?.igstAmount ?? 0,
      lineTotal: br?.lineTotalWithTax ?? Number(it.lineTotal),
      hsnCode,
    };
  });

  return {
    merchantBusinessName: m.legalName,
    merchantTradeName: m.tradeName ?? m.legalName,
    merchantLogoUrl: m.logoUrl ?? null,
    outletName: o.name,
    outletAddress: formatAddressBlock(o),
    outletPhone: o.phone,
    outletGstin: o.gstin,
    outletCurrency: o.currency,

    invoiceNumber: order.gstInvoiceNumber,
    invoiceDate: formatInvoiceDateInTimezone(order.billedAt ?? order.updatedAt, o.timezone),
    serviceMode: serviceModeLabel(order.orderType),
    tableName: order.orderType === "dine_in" ? order.table?.name ?? null : null,
    staffName: order.staff?.fullName ?? null,

    customerName: order.customer?.fullName ?? null,
    customerMobile: order.customer?.phone ?? null,
    customerEmail: order.customer?.email ?? null,
    customerGstin: order.customer?.gstin ?? null,
    customerAddress: null as string | null,

    lineItems,
    gstSlabByRate: byRate,

    subtotal: bill.subtotal,
    totalDiscount: bill.discountAmount,
    taxableAmount: bill.taxableAmount,
    totalTax: bill.taxAmount,
    additionalCharges: bill.additionalCharges,
    additionalChargesTax: bill.additionalChargesTax,
    tipAmount: bill.tipAmount,
    totalAmount: bill.totalAmount,
    amountInWords,

    payments,
    receiptFooterText: prefs?.receiptFooterText ?? null,
    declarationText: "This is a computer generated invoice.",
  };
}
