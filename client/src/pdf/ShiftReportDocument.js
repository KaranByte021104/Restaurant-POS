import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { format, parseISO } from "date-fns";
import { ensurePdfFonts, pdfFontFamily } from "../lib/pdf";
const APP_NAME = "Restaurant POS";
const MAX_ORDERS_ON_PDF = 50;
const rupee = (n) => `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;
function buildStyles(ff) {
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
function formatOrderTime(iso) {
    try {
        return format(parseISO(iso), "dd-MMM-yyyy HH:mm");
    }
    catch {
        return iso;
    }
}
export function ShiftReportDocument({ data }) {
    ensurePdfFonts();
    const styles = buildStyles(pdfFontFamily);
    const generatedAt = format(new Date(), "dd-MMM-yyyy HH:mm");
    const variance = data.cashVariance;
    const varianceColor = variance == null ? "#111827" : variance < 0 ? "#DC2626" : "#16A34A";
    const ordersSlice = data.orders.slice(0, MAX_ORDERS_ON_PDF);
    const truncatedNote = data.ordersTotalCount > MAX_ORDERS_ON_PDF;
    return (_jsx(Document, { children: _jsxs(Page, { size: "A4", orientation: "landscape", style: styles.page, children: [_jsx(Text, { style: styles.title, children: data.outletName }), _jsxs(Text, { style: styles.sub, children: ["SHIFT REPORT \u00B7 Generated ", generatedAt] }), _jsxs(View, { style: styles.box, children: [_jsx(Text, { style: styles.boxTitle, children: "Shift summary" }), _jsxs(View, { style: styles.row, children: [_jsxs(Text, { style: { width: "25%" }, children: ["Register: ", data.registerName] }), _jsxs(Text, { style: { width: "25%" }, children: ["Opened by: ", data.staffName ?? "—"] }), _jsxs(Text, { style: { width: "25%" }, children: ["Duration: ", data.duration ?? "—"] }), _jsxs(Text, { style: { width: "25%" }, children: ["Variance:", " ", _jsx(Text, { style: { color: varianceColor }, children: variance != null ? rupee(variance) : "—" })] })] }), _jsx(View, { style: styles.row, children: _jsxs(Text, { children: ["Opening: ", rupee(data.openingFloat), " \u00B7 Closing:", " ", data.closingFloat != null ? rupee(data.closingFloat) : "—"] }) })] }), _jsxs(View, { style: styles.grid2, children: [_jsxs(View, { style: styles.col, children: [_jsx(Text, { style: styles.h2, children: "Totals" }), _jsxs(Text, { children: ["Orders: ", data.salesSummary.totalOrders] }), _jsxs(Text, { children: ["Sales: ", rupee(data.salesSummary.totalSales)] }), _jsxs(Text, { children: ["Discounts: ", rupee(data.salesSummary.totalDiscounts)] }), _jsxs(Text, { children: ["Tax: ", rupee(data.salesSummary.totalTax)] }), _jsxs(Text, { children: ["Tips: ", rupee(data.salesSummary.totalTips)] })] }), _jsxs(View, { style: styles.col, children: [_jsx(Text, { style: styles.h2, children: "Payment modes" }), data.salesSummary.byPaymentMode.map((p, i) => (_jsxs(Text, { children: [p.mode, ": ", rupee(p.amount)] }, i)))] })] }), _jsx(Text, { style: styles.h2, children: "Service mode" }), _jsx(View, { style: styles.modes, children: data.salesSummary.byServiceMode.map((m, i) => (_jsxs(View, { style: styles.modeCard, children: [_jsx(Text, { style: { fontWeight: 700 }, children: m.mode }), _jsxs(Text, { children: ["Orders: ", m.orderCount] }), _jsxs(Text, { children: ["Sales: ", rupee(m.salesTotal)] })] }, i))) }), _jsx(Text, { style: styles.h2, children: "Orders" }), _jsxs(View, { style: styles.th, children: [_jsx(Text, { style: [styles.td, { width: "14%" }], children: "Invoice" }), _jsx(Text, { style: [styles.td, { width: "18%" }], children: "Table / mode" }), _jsx(Text, { style: [styles.td, { width: "22%" }], children: "Time" }), _jsx(Text, { style: [styles.td, { width: "12%" }], children: "Amount" }), _jsx(Text, { style: [styles.td, { width: "18%" }], children: "Payment" })] }), ordersSlice.map((o, i) => (_jsxs(View, { style: styles.tr, wrap: false, children: [_jsx(Text, { style: [styles.td, { width: "14%" }], children: o.invoiceNumber ?? "—" }), _jsx(Text, { style: [styles.td, { width: "18%" }], children: o.tableNameOrMode }), _jsx(Text, { style: [styles.td, { width: "22%" }], children: formatOrderTime(o.completedAt) }), _jsx(Text, { style: [styles.td, { width: "12%" }], children: rupee(o.totalAmount) }), _jsx(Text, { style: [styles.td, { width: "18%" }], children: o.paymentMode })] }, i))), truncatedNote ? (_jsxs(Text, { style: styles.note, children: ["Showing first ", MAX_ORDERS_ON_PDF, " orders. Full data available in the Invoices report."] })) : null, data.notes?.trim() ? (_jsxs(View, { style: { marginTop: 8 }, children: [_jsx(Text, { style: styles.h2, children: "Notes" }), _jsx(Text, { children: data.notes.trim() })] })) : null, _jsxs(Text, { style: styles.footer, children: ["Generated by ", APP_NAME, " POS \u2014 ", generatedAt] })] }) }));
}
