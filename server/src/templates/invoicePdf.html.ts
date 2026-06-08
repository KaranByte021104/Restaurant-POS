type InvoicePdfPayload = {
  merchantBusinessName: string;
  merchantTradeName: string;
  outletName: string;
  outletAddress: string;
  outletGstin: string | null;
  outletPhone: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  serviceMode: string;
  tableName: string | null;
  staffName: string | null;
  customerName: string | null;
  lineItems: Array<{
    itemName: string;
    variantName: string | null;
    addons: string | null;
    quantity: number;
    unitPrice: number;
    taxableAmount: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    cgstRate: number;
    sgstRate: number;
    igstRate: number;
    lineTotal: number;
    hsnCode: string | null;
  }>;
  subtotal: number;
  totalDiscount: number;
  taxableAmount: number;
  totalTax: number;
  additionalCharges: number;
  additionalChargesTax: number;
  tipAmount: number;
  totalAmount: number;
  amountInWords: string;
  payments: Array<{ paymentMode: string; amount: number; gatewayReference: string | null; recordedAt: string }> | null;
  receiptFooterText: string | null;
  declarationText: string;
};

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderInvoicePdfHtml(p: InvoicePdfPayload): string {
  const lines = p.lineItems
    .map(
      (it) => {
        const ratePct = it.igstRate > 0.001 ? it.igstRate : it.cgstRate + it.sgstRate;
        return `<tr>
          <td>${esc(it.itemName)}${it.variantName ? ` (${esc(it.variantName)})` : ""}${it.addons ? `<br/><small>${esc(it.addons)}</small>` : ""}</td>
          <td>${it.hsnCode ? esc(it.hsnCode) : "—"}</td>
          <td style="text-align:right">${it.quantity}</td>
          <td style="text-align:right">${it.unitPrice.toFixed(2)}</td>
          <td style="text-align:right">${it.taxableAmount.toFixed(2)}</td>
          <td style="text-align:right">${ratePct.toFixed(1)}%</td>
          <td style="text-align:right">${it.cgstAmount.toFixed(2)}</td>
          <td style="text-align:right">${it.sgstAmount.toFixed(2)}</td>
          <td style="text-align:right">${it.igstAmount.toFixed(2)}</td>
          <td style="text-align:right">${it.lineTotal.toFixed(2)}</td>
        </tr>`;
      }
    )
    .join("");

  const pays =
    p.payments?.map(
      (x) =>
        `<tr><td>${esc(x.paymentMode)}</td><td style="text-align:right">${x.amount.toFixed(2)}</td><td>${esc(x.gatewayReference ?? "—")}</td><td>${esc(x.recordedAt)}</td></tr>`,
    ) ?? [];

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Invoice ${esc(p.invoiceNumber)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;margin:16px;font-size:10px;}
h1{font-size:16px;}
table{border-collapse:collapse;width:100%;margin:8px 0;}
th,td{border:1px solid #333;padding:4px;}
th{background:#eee;}
.tot{float:right;width:280px;margin-top:12px;}
.tot td{border:none;padding:2px 4px;}
</style></head><body>
<h1>Tax Invoice</h1>
<p><strong>${esc(p.merchantTradeName)}</strong><br/>${esc(p.merchantBusinessName)}</p>
<p><strong>${esc(p.outletName)}</strong><br/>${esc(p.outletAddress).replace(/\n/g, "<br/>")}<br/>
${p.outletGstin ? `GSTIN: ${esc(p.outletGstin)}<br/>` : ""}${p.outletPhone ? `Phone: ${esc(p.outletPhone)}` : ""}</p>
<p><strong>Invoice No:</strong> ${esc(p.invoiceNumber)} &nbsp; <strong>Date:</strong> ${esc(p.invoiceDate)}<br/>
<strong>Service:</strong> ${esc(p.serviceMode)} ${p.tableName ? ` &nbsp; <strong>Table:</strong> ${esc(p.tableName)}` : ""}<br/>
<strong>Staff:</strong> ${esc(p.staffName ?? "—")}</p>
<p><strong>Customer:</strong> ${esc(p.customerName ?? "Walk-in / —")}</p>
<table><thead><tr><th>Item</th><th>HSN</th><th>Qty</th><th>Rate</th><th>Taxable</th><th>GST%</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total</th></tr></thead><tbody>${lines}</tbody></table>
<table class="tot">
<tr><td>Subtotal</td><td style="text-align:right">${p.subtotal.toFixed(2)}</td></tr>
<tr><td>Discount</td><td style="text-align:right">${p.totalDiscount.toFixed(2)}</td></tr>
<tr><td>Taxable</td><td style="text-align:right">${p.taxableAmount.toFixed(2)}</td></tr>
<tr><td>Tax</td><td style="text-align:right">${p.totalTax.toFixed(2)}</td></tr>
<tr><td>Addl. charges</td><td style="text-align:right">${p.additionalCharges.toFixed(2)}</td></tr>
<tr><td>Addl. charges tax</td><td style="text-align:right">${p.additionalChargesTax.toFixed(2)}</td></tr>
<tr><td>Tip</td><td style="text-align:right">${p.tipAmount.toFixed(2)}</td></tr>
<tr><td><strong>Grand total</strong></td><td style="text-align:right"><strong>${p.totalAmount.toFixed(2)}</strong></td></tr>
</table>
<p style="clear:both;margin-top:48px;"><em>${esc(p.amountInWords)}</em></p>
${pays.length ? `<h3>Payments</h3><table><thead><tr><th>Mode</th><th>Amount</th><th>Ref</th><th>Recorded</th></tr></thead><tbody>${pays.join("")}</tbody></table>` : ""}
<p style="margin-top:24px;font-size:10px;">${p.receiptFooterText ? esc(p.receiptFooterText) + "<br/>" : ""}${esc(p.declarationText)}</p>
</body></html>`;
}
