import type { KotPrintData } from "../types/kotPrint";

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export function KotPrintLayout({
  data,
  anyUrgent = false,
}: {
  data: KotPrintData;
  anyUrgent?: boolean;
}) {
  const modeLabel =
    data.serviceMode === "dine_in" ? "Dine-in" : data.serviceMode === "takeaway" ? "Takeaway" : "Delivery";

  return (
    <>
      <style>{`
        @page { size: 80mm auto; margin: 4mm; }
        @media print {
          body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
        .kot-wrap {
          max-width: 80mm;
          margin: 0 auto;
          font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
          color: #000;
          background: #fff;
          font-size: 13px;
          line-height: 1.35;
        }
        .kot-title { text-align: center; font-weight: 800; font-size: 15px; margin: 0 0 4px; }
        .kot-sub { text-align: center; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; margin: 0 0 8px; }
        .kot-dash { border-top: 1px dashed #000; margin: 8px 0; }
        .kot-row { font-size: 12px; margin: 2px 0; }
        .kot-muted { font-size: 11px; color: #222; }
        .kot-item { display: flex; gap: 8px; align-items: flex-start; margin: 10px 0; }
        .kot-qty {
          flex-shrink: 0;
          width: 28px;
          height: 28px;
          border-radius: 999px;
          border: 2px solid #000;
          font-weight: 800;
          font-size: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .kot-item-body { flex: 1; min-width: 0; }
        .kot-name { font-weight: 700; font-size: 14px; word-break: break-word; }
        .kot-variant { font-size: 12px; margin-top: 2px; word-break: break-word; }
        .kot-addons { font-size: 10px; margin-top: 2px; word-break: break-word; }
        .kot-notes {
          margin-top: 4px;
          padding: 4px 6px;
          background: #fef3c7;
          border: 1px solid #d97706;
          font-size: 11px;
          word-break: break-word;
        }
        .kot-course {
          display: inline-block;
          margin-top: 4px;
          padding: 2px 6px;
          border: 1px solid #000;
          border-radius: 4px;
          font-size: 10px;
          font-weight: 600;
          text-transform: capitalize;
        }
        .kot-footer { text-align: center; font-size: 11px; font-weight: 700; margin-top: 8px; }
        .kot-printed { text-align: center; font-size: 9px; color: #444; margin-top: 10px; }
      `}</style>
      <div className="kot-wrap">
        <p className="kot-title">{data.outletName}</p>
        <p className="kot-sub">KITCHEN ORDER TICKET</p>
        <div className="kot-dash" />
        <div className="kot-row">
          <strong>{modeLabel}</strong> · {data.tableNameOrMode}
        </div>
        <div className="kot-muted kot-row">Order {formatTime(data.createdAt)}</div>
        <div className="kot-muted kot-row">KOT #{data.kotNumber}</div>
        {data.station ? <div className="kot-muted kot-row">Station: {data.station}</div> : null}
        <div className="kot-dash" />
        {data.items.map((it, idx) => (
          <div key={idx} className="kot-item">
            <div className="kot-qty">{it.quantity}</div>
            <div className="kot-item-body">
              <div className="kot-name">{it.itemName}</div>
              {it.variantName ? <div className="kot-variant">{it.variantName}</div> : null}
              {it.addons ? <div className="kot-addons">{it.addons}</div> : null}
              {it.notes?.trim() ? <div className="kot-notes">{it.notes.trim()}</div> : null}
              {it.course?.trim() ? <span className="kot-course">{it.course.trim()}</span> : null}
            </div>
          </div>
        ))}
        <div className="kot-dash" />
        {anyUrgent ? <p className="kot-footer">Please prepare immediately</p> : null}
        <p className="kot-printed">Printed {new Date().toLocaleString("en-IN")}</p>
      </div>
    </>
  );
}
