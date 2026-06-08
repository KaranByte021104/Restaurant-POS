export type MorningBriefingPdfInput = {
  summaryDateStr: string;
  timezone: string;
  businessName: string;
  salesTotal: number;
  orderCount: number;
  tipsTotal: number;
  pettyTotal: number;
  alertCount: number;
  topLines: string[];
  shiftLines: string[];
};

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderMorningBriefingPdfHtml(d: MorningBriefingPdfInput): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Daily summary ${esc(d.summaryDateStr)}</title>
<style>body{font-family:Arial,sans-serif;color:#000;margin:20px;font-size:12px;}h1{font-size:16px;}ul{padding-left:18px;}</style>
</head><body>
<h1>Daily summary — ${esc(d.businessName)}</h1>
<p>Date: ${esc(d.summaryDateStr)} (${esc(d.timezone)})</p>
<ul>
<li>Total sales: ₹${d.salesTotal.toFixed(2)}</li>
<li>Orders completed: ${d.orderCount}</li>
<li>Tips collected: ₹${d.tipsTotal.toFixed(2)}</li>
<li>Petty cash: ₹${d.pettyTotal.toFixed(2)}</li>
<li>Inventory alert rows: ${d.alertCount}</li>
</ul>
<h2>Top items</h2><ul>${d.topLines.map((l) => `<li>${esc(l.replace(/^-\s*/, ""))}</li>`).join("")}</ul>
<h2>Shifts</h2><ul>${d.shiftLines.map((l) => `<li>${esc(l.replace(/^-\s*/, ""))}</li>`).join("")}</ul>
<p style="margin-top:24px;font-size:10px;">Automated owner briefing (PDF).</p>
</body></html>`;
}
