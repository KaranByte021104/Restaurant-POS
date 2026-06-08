import type {
  ShiftReportData,
  ShiftReportOrderRow,
  ShiftReportStaffRow,
} from "../services/shift-report-data.service.js";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Black-on-white printable shift report (Sprint 18). */
export function renderShiftReportHtml(data: ShiftReportData): string {
  const rows = data.orders
    .map(
      (o: ShiftReportOrderRow) =>
        `<tr><td>${esc(o.invoiceNumber ?? "—")}</td><td>${esc(o.tableNameOrMode)}</td><td style="text-align:right">${o.totalAmount.toFixed(2)}</td><td>${esc(o.paymentMode)}</td><td>${esc(o.completedAt)}</td></tr>`,
    )
    .join("");

  const staffRows = data.staffActivity
    .map(
      (s: ShiftReportStaffRow) =>
        `<tr><td>${esc(s.staffName)}</td><td style="text-align:right">${s.orderCount}</td><td style="text-align:right">${s.salesTotal.toFixed(2)}</td></tr>`,
    )
    .join("");

  const modeRows = data.salesSummary.byServiceMode
    .map(
      (m: { mode: string; orderCount: number; salesTotal: number }) =>
        `<tr><td>${esc(m.mode)}</td><td style="text-align:right">${m.orderCount}</td><td style="text-align:right">${m.salesTotal.toFixed(2)}</td></tr>`,
    )
    .join("");

  const payRows = data.salesSummary.byPaymentMode
    .map((p: { mode: string; amount: number }) => `<tr><td>${esc(p.mode)}</td><td style="text-align:right">${p.amount.toFixed(2)}</td></tr>`)
    .join("");

  const expenseRows = data.expensesSummary.items
    .map(
      (e) =>
        `<tr><td>${esc(e.recordedAt)}</td><td>${esc(e.category)}</td><td style="text-align:right">${e.amount.toFixed(2)}</td><td>${esc(e.description)}</td></tr>`,
    )
    .join("");

  const purchaseRows = data.purchasesSummary.items
    .map(
      (p) =>
        `<tr><td>${esc(p.createdAt)}</td><td>${esc(p.poNumber)}</td><td>${esc(p.supplierName)}</td><td>${esc(p.status)}</td><td style="text-align:right">${p.totalAmount.toFixed(2)}</td></tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Shift Report</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#000;background:#fff;margin:16px;font-size:12px;}
h1{font-size:18px;margin:0 0 8px;}
h2{font-size:14px;margin:16px 0 6px;border-bottom:1px solid #000;padding-bottom:2px;}
table{border-collapse:collapse;width:100%;margin-bottom:8px;}
th,td{border:1px solid #000;padding:4px 6px;text-align:left;}
th{background:#f5f5f5;}
.muted{color:#333;}
</style></head><body>
<h1>Shift report</h1>
<p class="muted"><strong>Outlet:</strong> ${esc(data.outletName)} &nbsp;|&nbsp; <strong>Register:</strong> ${esc(data.registerName)}<br/>
<strong>Opened by:</strong> ${esc(data.staffName ?? "—")} &nbsp;|&nbsp; <strong>Shift ID:</strong> ${esc(data.shiftId)}<br/>
<strong>Started:</strong> ${esc(data.startedAt)} &nbsp;|&nbsp; <strong>Ended:</strong> ${esc(data.endedAt ?? "—")} &nbsp;|&nbsp; <strong>Duration:</strong> ${esc(data.duration ?? "—")}<br/>
<strong>Opening float:</strong> ${data.openingFloat.toFixed(2)} &nbsp;|&nbsp; <strong>Closing float:</strong> ${data.closingFloat != null ? data.closingFloat.toFixed(2) : "—"} &nbsp;|&nbsp; <strong>Cash variance:</strong> ${data.cashVariance != null ? data.cashVariance.toFixed(2) : "—"}
</p>

<h2>Sales summary</h2>
<p>Total orders: ${data.salesSummary.totalOrders} &nbsp;|&nbsp; Total sales: ${data.salesSummary.totalSales.toFixed(2)}<br/>
Discounts: ${data.salesSummary.totalDiscounts.toFixed(2)} &nbsp;|&nbsp; Tax: ${data.salesSummary.totalTax.toFixed(2)} &nbsp;|&nbsp; Tips: ${data.salesSummary.totalTips.toFixed(2)}
</p>

<h2>By service mode</h2>
<table><thead><tr><th>Mode</th><th>Orders</th><th>Sales</th></tr></thead><tbody>${modeRows}</tbody></table>

<h2>By payment mode (net)</h2>
<table><thead><tr><th>Mode</th><th>Amount</th></tr></thead><tbody>${payRows}</tbody></table>

<h2>Orders (page ${data.ordersPage} of ${Math.max(1, Math.ceil(data.ordersTotalCount / data.ordersPageSize))}, ${data.ordersPageSize} per page)</h2>
<table><thead><tr><th>Invoice</th><th>Table / mode</th><th>Total</th><th>Pay mode</th><th>Completed</th></tr></thead><tbody>${rows || "<tr><td colspan='5'>No orders</td></tr>"}</tbody></table>
<p class="muted">Total orders in shift: ${data.ordersTotalCount}</p>

<h2>Other staff activity</h2>
<table><thead><tr><th>Staff</th><th>Orders</th><th>Sales</th></tr></thead><tbody>${staffRows || "<tr><td colspan='3'>None</td></tr>"}</tbody></table>

<h2>Expenses</h2>
<p>Total records: ${data.expensesSummary.totalCount} &nbsp;|&nbsp; Total amount: ${data.expensesSummary.totalAmount.toFixed(2)}</p>
<table><thead><tr><th>Recorded at</th><th>Category</th><th>Amount</th><th>Description</th></tr></thead><tbody>${expenseRows || "<tr><td colspan='4'>None</td></tr>"}</tbody></table>

<h2>Purchases</h2>
<p>Total POs: ${data.purchasesSummary.totalCount} &nbsp;|&nbsp; Total amount: ${data.purchasesSummary.totalAmount.toFixed(2)}</p>
<table><thead><tr><th>Created at</th><th>PO #</th><th>Supplier</th><th>Status</th><th>Total</th></tr></thead><tbody>${purchaseRows || "<tr><td colspan='5'>None</td></tr>"}</tbody></table>

<h2>Notes</h2>
<p>${data.notes ? esc(data.notes) : "—"}</p>
</body></html>`;
}
