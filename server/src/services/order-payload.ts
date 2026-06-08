import { Prisma } from "@prisma/client";

export function money(n: Prisma.Decimal | number): number {
  return Number(typeof n === "number" ? n : n);
}

export const orderDetailInclude = {
  table: { select: { id: true, name: true } },
  staff: { select: { id: true, fullName: true } },
  customer: true,
  items: {
    where: { isActive: true },
    orderBy: { createdAt: "asc" as const },
    include: {
      menuItem: {
        select: {
          id: true,
          name: true,
          category: { select: { slaMins: true, kitchenStation: true } },
        },
      },
      menuVariant: { select: { id: true, name: true } },
      addons: {
        where: { isActive: true },
        include: { addonOption: { select: { id: true, name: true } } },
      },
      kitchenTicket: { select: { id: true, station: true, status: true, receivedAt: true, createdAt: true } },
    },
  },
  kitchenTickets: { where: { isActive: true }, orderBy: { createdAt: "asc" as const } },
  discounts: { where: { isActive: true } },
  payments: { where: { isActive: true }, orderBy: { createdAt: "desc" as const } },
} satisfies Prisma.OrderInclude;

export type OrderDetailRow = Prisma.OrderGetPayload<{ include: typeof orderDetailInclude }>;

export function serializeOrderDetail(o: OrderDetailRow) {
  return {
    id: o.id,
    invoiceNumber: o.orderNo,
    serviceMode: o.orderType,
    status: o.status,
    notes: o.notes,
    isOnHold: o.isOnHold,
    holdStartedAt: o.holdStartedAt?.toISOString() ?? null,
    subtotal: money(o.subtotal),
    discountTotal: money(o.discountTotal),
    taxTotal: money(o.taxTotal),
    grandTotal: money(o.grandTotal),
    tipAmount: money(o.tipAmount),
    gstInvoiceNumber: o.gstInvoiceNumber ?? null,
    billedAt: o.billedAt?.toISOString() ?? null,
    staffPromoPickIds: o.staffPromoPickIds ?? [],
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    table: o.table ? { id: o.table.id, name: o.table.name } : null,
    staff: o.staff ? { id: o.staff.id, fullName: o.staff.fullName } : null,
    customer: o.customer
      ? {
          id: o.customer.id,
          fullName: o.customer.fullName,
          phone: o.customer.phone,
          gstin: o.customer.gstin ?? null,
          loyaltyTier: o.customer.loyaltyTier ?? null,
          loyaltyPoints: o.customer.loyaltyPoints ?? 0,
        }
      : null,
    items: o.items.map((it) => ({
      id: it.id,
      menuItemId: it.menuItemId,
      menuItemName: it.menuItem.name,
      variantId: it.menuVariantId,
      variantName: it.menuVariant?.name ?? null,
      quantity: it.quantity,
      unitPrice: money(it.unitPrice),
      lineTotal: money(it.lineTotal),
      notes: it.notes,
      course: it.course,
      kdsStatus: it.kdsStatus,
      firedAt: it.firedAt?.toISOString() ?? null,
      addons: it.addons.map((a) => ({
        id: a.id,
        addonOptionId: a.addonOptionId,
        name: a.addonOption.name,
        unitPrice: money(a.unitPrice),
      })),
      kitchenTicket: it.kitchenTicket,
    })),
    kitchenTickets: o.kitchenTickets.map((k) => ({
      id: k.id,
      station: k.station,
      status: k.status,
      assignedTo: k.assignedTo,
      createdAt: k.createdAt.toISOString(),
    })),
    discounts: o.discounts.map((d) => ({
      id: d.id,
      label: d.label,
      amount: money(d.amount),
      reason: d.reason ?? null,
      scope: d.scope,
      discountType: d.discountType,
      discountValue: money(d.discountValue),
      promoRuleId: d.promoRuleId ?? null,
    })),
    payments: o.payments.map((p) => ({
      id: p.id,
      method: p.method,
      status: p.status,
      amount: money(p.amount),
      paidAt: p.paidAt?.toISOString() ?? null,
    })),
  };
}
