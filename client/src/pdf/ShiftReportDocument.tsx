import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { format, parseISO } from "date-fns";
import type { ShiftReportDataPdf } from "../types/shiftReportPdf";
import { ensurePdfFonts, pdfFontFamily } from "../lib/pdf";

const APP_NAME = "Restaurant POS";
const MAX_ORDERS_ON_PDF = 50;

const rupee = (n: number) =>
  `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;

function buildStyles(ff: "PdfSans" | "Helvetica") {
  return StyleSheet.create({
    page: { fontFamily: ff, fontSize: 8, padding: 24, color: "#111827" },
    title: { fontSize: 14, fontWeight: 700, marginBottom: 4 },
    sub: { fontSize: 9, color: "#4b5563", marginBottom: 10 },
    box: { borderWidth: 1, borderColor: "#d1d5db", padding: 8, marginBottom: 10 },
    boxTitle: { fontSize: 9, fontWeight: 700, marginBottom: 6 },
    row: { flexDirection: "row", marginBottom: 3 },
    grid2: { flexDirection: "row", marginBottom: 10 },
    col: { flex: 1, paddingRight: 12 },
    h2: { fontSize: 10, fontWeight: 700, marginTop: 8, marginBottom: 4 },
    th: { flexDirection: "row", backgroundColor: "#e5e7eb", paddingVertical: 4, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: "#9ca3af" },
    tr: { flexDirection: "row", paddingVertical: 3, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: "#e5e7eb" },
    td: { fontSize: 7 },
    modes: { flexDirection: "row", marginBottom: 8 },
    modeCard: { flex: 1, borderWidth: 1, borderColor: "#e5e7eb", padding: 6, marginRight: 8 },
    footer: { marginTop: 12, fontSize: 7, color: "#6b7280" },
    note: { fontSize: 7, fontStyle: "italic", color: "#6b7280", marginTop: 4 },
  });
}

function formatOrderTime(iso: string): string {
  try {
    return format(parseISO(iso), "dd-MMM-yyyy HH:mm");
  } catch {
    return iso;
  }
}

export function ShiftReportDocument({ data }: { data: ShiftReportDataPdf }) {
  ensurePdfFonts();
  const styles = buildStyles(pdfFontFamily);
  const generatedAt = format(new Date(), "dd-MMM-yyyy HH:mm");
  const variance = data.cashVariance;
  const varianceColor =
    variance == null ? "#111827" : variance < 0 ? "#DC2626" : "#16A34A";

  const ordersSlice = data.orders.slice(0, MAX_ORDERS_ON_PDF);
  const truncatedNote = data.ordersTotalCount > MAX_ORDERS_ON_PDF;

  return (
    <Document>
      <Page size="A4" orientation="landscape" style={styles.page}>
        <Text style={styles.title}>{data.outletName}</Text>
        <Text style={styles.sub}>SHIFT REPORT · Generated {generatedAt}</Text>

        <View style={styles.box}>
          <Text style={styles.boxTitle}>Shift summary</Text>
          <View style={styles.row}>
            <Text style={{ width: "25%" }}>Register: {data.registerName}</Text>
            <Text style={{ width: "25%" }}>Opened by: {data.staffName ?? "—"}</Text>
            <Text style={{ width: "25%" }}>Duration: {data.duration ?? "—"}</Text>
            <Text style={{ width: "25%" }}>
              Variance:{" "}
              <Text style={{ color: varianceColor }}>
                {variance != null ? rupee(variance) : "—"}
              </Text>
            </Text>
          </View>
          <View style={styles.row}>
            <Text>
              Opening: {rupee(data.openingFloat)} · Closing:{" "}
              {data.closingFloat != null ? rupee(data.closingFloat) : "—"}
            </Text>
          </View>
        </View>

        <View style={styles.grid2}>
          <View style={styles.col}>
            <Text style={styles.h2}>Totals</Text>
            <Text>Orders: {data.salesSummary.totalOrders}</Text>
            <Text>Sales: {rupee(data.salesSummary.totalSales)}</Text>
            <Text>Discounts: {rupee(data.salesSummary.totalDiscounts)}</Text>
            <Text>Tax: {rupee(data.salesSummary.totalTax)}</Text>
            <Text>Tips: {rupee(data.salesSummary.totalTips)}</Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.h2}>Payment modes</Text>
            {data.salesSummary.byPaymentMode.map((p, i) => (
              <Text key={i}>
                {p.mode}: {rupee(p.amount)}
              </Text>
            ))}
          </View>
        </View>

        <Text style={styles.h2}>Service mode</Text>
        <View style={styles.modes}>
          {data.salesSummary.byServiceMode.map((m, i) => (
            <View key={i} style={styles.modeCard}>
              <Text style={{ fontWeight: 700 }}>{m.mode}</Text>
              <Text>Orders: {m.orderCount}</Text>
              <Text>Sales: {rupee(m.salesTotal)}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.h2}>Orders</Text>
        <View style={styles.th}>
          <Text style={[styles.td, { width: "14%" }]}>Invoice</Text>
          <Text style={[styles.td, { width: "18%" }]}>Table / mode</Text>
          <Text style={[styles.td, { width: "22%" }]}>Time</Text>
          <Text style={[styles.td, { width: "12%" }]}>Amount</Text>
          <Text style={[styles.td, { width: "18%" }]}>Payment</Text>
        </View>
        {ordersSlice.map((o, i) => (
          <View key={i} style={styles.tr} wrap={false}>
            <Text style={[styles.td, { width: "14%" }]}>{o.invoiceNumber ?? "—"}</Text>
            <Text style={[styles.td, { width: "18%" }]}>{o.tableNameOrMode}</Text>
            <Text style={[styles.td, { width: "22%" }]}>{formatOrderTime(o.completedAt)}</Text>
            <Text style={[styles.td, { width: "12%" }]}>{rupee(o.totalAmount)}</Text>
            <Text style={[styles.td, { width: "18%" }]}>{o.paymentMode}</Text>
          </View>
        ))}
        {truncatedNote ? (
          <Text style={styles.note}>
            Showing first {MAX_ORDERS_ON_PDF} orders. Full data available in the Invoices report.
          </Text>
        ) : null}

        {data.notes?.trim() ? (
          <View style={{ marginTop: 8 }}>
            <Text style={styles.h2}>Notes</Text>
            <Text>{data.notes.trim()}</Text>
          </View>
        ) : null}

        <Text style={styles.footer}>
          Generated by {APP_NAME} POS — {generatedAt}
        </Text>
      </Page>
    </Document>
  );
}
