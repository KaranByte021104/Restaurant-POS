import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import { ensurePdfFonts, pdfFontFamily } from "../lib/pdf";
import { absolutizeMediaUrl, isRasterImageUrlForPdf } from "../lib/mediaUrl";
const rupee = (n) => `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;
/** Keeps whole words — avoids "Burg-" / "Ahmed-" when the layout briefly mis-measures width. */
function hyphenateWordOnlyAtSpaces(word) {
    return [word];
}
function buildStyles(ff) {
    return StyleSheet.create({
        page: { fontFamily: ff, fontSize: 7.5, padding: 22, color: "#111827" },
        /** Fixed split so merchant block never collapses to a few px beside "TAX INVOICE". */
        headerRow: { flexDirection: "row", marginBottom: 10, alignItems: "flex-start" },
        headerLeft: { width: "74%", paddingRight: 10, flexDirection: "column" },
        headerRight: { width: "26%", alignItems: "flex-end" },
        brandBlock: { flexDirection: "row", width: "100%", alignItems: "flex-start" },
        brandTextCol: {
            flexGrow: 1,
            flexShrink: 0,
            minWidth: 280,
            paddingLeft: 2,
        },
        logo: { width: 48, height: 48, marginRight: 10, flexShrink: 0, objectFit: "contain" },
        logoSpacer: { width: 48, height: 1, marginRight: 10, flexShrink: 0 },
        bizName: { fontSize: 12, fontWeight: 700 },
        tradeName: { fontSize: 8, marginTop: 2, color: "#374151" },
        addr: { fontSize: 7, marginTop: 4, color: "#4b5563", lineHeight: 1.4 },
        taxInvoice: { fontSize: 11, fontWeight: 700, textAlign: "right" },
        row2: { flexDirection: "row", marginBottom: 8, gap: 8 },
        col: { flex: 1 },
        label: { fontSize: 7, color: "#6b7280", marginBottom: 2 },
        val: { fontSize: 8, fontWeight: 600 },
        tableHeader: {
            flexDirection: "row",
            backgroundColor: "#e5e7eb",
            paddingVertical: 4,
            paddingHorizontal: 3,
            borderBottomWidth: 1,
            borderBottomColor: "#9ca3af",
        },
        th: { fontSize: 6.5, fontWeight: 700, color: "#111827" },
        tr: { flexDirection: "row", paddingVertical: 3, paddingHorizontal: 3, borderBottomWidth: 0.5, borderBottomColor: "#e5e7eb" },
        trAlt: { backgroundColor: "#f9fafb" },
        td: { fontSize: 6.5 },
        totalsBox: { marginTop: 8, alignSelf: "flex-end", width: 200, borderWidth: 1, borderColor: "#111827", padding: 8 },
        totalGrand: { fontSize: 11, fontWeight: 700, marginTop: 4 },
        words: { fontSize: 7, fontStyle: "italic", marginTop: 6, color: "#374151" },
        footer: { marginTop: 14, fontSize: 6.5, color: "#6b7280", textAlign: "center" },
        decl: { marginTop: 4, fontSize: 7, textAlign: "center" },
    });
}
const COLS = {
    sr: { width: "4%" },
    desc: { width: "22%" },
    hsn: { width: "8%" },
    qty: { width: "5%" },
    rate: { width: "9%" },
    disc: { width: "8%" },
    taxable: { width: "9%" },
    gstrate: { width: "7%" },
    cgst: { width: "8%" },
    sgst: { width: "8%" },
    igst: { width: "8%" },
    tot: { width: "10%" },
};
export function InvoiceDocument({ data }) {
    ensurePdfFonts();
    const styles = buildStyles(pdfFontFamily);
    const logoUrl = absolutizeMediaUrl(data.merchantLogoUrl);
    const logoForPdf = logoUrl && isRasterImageUrlForPdf(data.merchantLogoUrl) ? logoUrl : null;
    const lineRows = data.lineItems.map((it, i) => {
        const ratePct = it.igstRate > 0.001 ? it.igstRate : it.cgstRate + it.sgstRate;
        const desc = [it.itemName, it.variantName ? `(${it.variantName})` : "", it.addons ? `\n${it.addons}` : ""]
            .filter(Boolean)
            .join(" ");
        return (_jsxs(View, { style: [styles.tr, i % 2 === 1 ? styles.trAlt : {}], wrap: false, children: [_jsx(Text, { style: [styles.td, COLS.sr], children: i + 1 }), _jsx(Text, { style: [styles.td, COLS.desc], children: desc }), _jsx(Text, { style: [styles.td, COLS.hsn], children: it.hsnCode ?? "—" }), _jsx(Text, { style: [styles.td, COLS.qty], children: it.quantity }), _jsx(Text, { style: [styles.td, COLS.rate], children: rupee(it.unitPrice) }), _jsx(Text, { style: [styles.td, COLS.disc], children: rupee(it.discountAmount) }), _jsx(Text, { style: [styles.td, COLS.taxable], children: rupee(it.taxableAmount) }), _jsxs(Text, { style: [styles.td, COLS.gstrate], children: [ratePct.toFixed(2), "%"] }), _jsx(Text, { style: [styles.td, COLS.cgst], children: rupee(it.cgstAmount) }), _jsx(Text, { style: [styles.td, COLS.sgst], children: rupee(it.sgstAmount) }), _jsx(Text, { style: [styles.td, COLS.igst], children: rupee(it.igstAmount) }), _jsx(Text, { style: [styles.td, COLS.tot], children: rupee(it.lineTotal) })] }, i));
    });
    return (_jsx(Document, { children: _jsxs(Page, { size: "A4", style: styles.page, children: [_jsxs(View, { style: styles.headerRow, children: [_jsx(View, { style: styles.headerLeft, children: _jsxs(View, { style: styles.brandBlock, children: [logoForPdf ? (_jsx(Image, { src: logoForPdf, style: styles.logo })) : (_jsx(View, { style: styles.logoSpacer })), _jsxs(View, { style: styles.brandTextCol, children: [_jsx(Text, { style: styles.bizName, hyphenationCallback: hyphenateWordOnlyAtSpaces, children: data.merchantBusinessName }), data.merchantTradeName && data.merchantTradeName !== data.merchantBusinessName ? (_jsx(Text, { style: styles.tradeName, hyphenationCallback: hyphenateWordOnlyAtSpaces, children: data.merchantTradeName })) : null, _jsx(Text, { style: styles.addr, hyphenationCallback: hyphenateWordOnlyAtSpaces, children: data.outletAddress.replace(/\n/g, " · ") }), data.outletPhone ? (_jsxs(Text, { style: styles.addr, hyphenationCallback: hyphenateWordOnlyAtSpaces, children: ["Ph: ", data.outletPhone] })) : null, data.outletGstin ? (_jsxs(Text, { style: styles.addr, hyphenationCallback: hyphenateWordOnlyAtSpaces, children: ["GSTIN: ", data.outletGstin] })) : null] })] }) }), _jsx(View, { style: styles.headerRight, children: _jsx(Text, { style: styles.taxInvoice, children: "TAX INVOICE" }) })] }), _jsxs(View, { style: styles.row2, children: [_jsxs(View, { style: styles.col, children: [_jsx(Text, { style: styles.label, children: "Invoice No." }), _jsx(Text, { style: styles.val, children: data.invoiceNumber }), _jsx(Text, { style: [styles.label, { marginTop: 4 }], children: "Invoice date" }), _jsx(Text, { style: styles.val, children: data.invoiceDate }), _jsx(Text, { style: [styles.label, { marginTop: 4 }], children: "Service" }), _jsx(Text, { style: styles.val, children: data.serviceMode }), _jsx(Text, { style: [styles.label, { marginTop: 4 }], children: "Table / mode" }), _jsx(Text, { style: styles.val, children: data.tableName ?? data.serviceMode }), data.staffName ? (_jsxs(_Fragment, { children: [_jsx(Text, { style: [styles.label, { marginTop: 4 }], children: "Staff" }), _jsx(Text, { style: styles.val, children: data.staffName })] })) : null] }), _jsxs(View, { style: styles.col, children: [_jsx(Text, { style: styles.label, children: "Customer" }), _jsx(Text, { style: styles.val, children: data.customerName ?? "—" }), data.customerMobile ? (_jsxs(_Fragment, { children: [_jsx(Text, { style: [styles.label, { marginTop: 4 }], children: "Mobile" }), _jsx(Text, { style: styles.val, children: data.customerMobile })] })) : null, data.customerGstin ? (_jsxs(_Fragment, { children: [_jsx(Text, { style: [styles.label, { marginTop: 4 }], children: "GSTIN" }), _jsx(Text, { style: styles.val, children: data.customerGstin })] })) : null, data.customerAddress ? (_jsxs(_Fragment, { children: [_jsx(Text, { style: [styles.label, { marginTop: 4 }], children: "Address" }), _jsx(Text, { style: styles.val, children: data.customerAddress })] })) : null] })] }), _jsxs(View, { style: styles.tableHeader, wrap: false, children: [_jsx(Text, { style: [styles.th, COLS.sr], children: "Sr" }), _jsx(Text, { style: [styles.th, COLS.desc], children: "Description" }), _jsx(Text, { style: [styles.th, COLS.hsn], children: "HSN" }), _jsx(Text, { style: [styles.th, COLS.qty], children: "Qty" }), _jsx(Text, { style: [styles.th, COLS.rate], children: "Rate" }), _jsx(Text, { style: [styles.th, COLS.disc], children: "Disc." }), _jsx(Text, { style: [styles.th, COLS.taxable], children: "Taxable" }), _jsx(Text, { style: [styles.th, COLS.gstrate], children: "GST%" }), _jsx(Text, { style: [styles.th, COLS.cgst], children: "CGST" }), _jsx(Text, { style: [styles.th, COLS.sgst], children: "SGST" }), _jsx(Text, { style: [styles.th, COLS.igst], children: "IGST" }), _jsx(Text, { style: [styles.th, COLS.tot], children: "Total" })] }), lineRows, _jsxs(View, { style: styles.totalsBox, children: [_jsxs(View, { style: { flexDirection: "row", justifyContent: "space-between" }, children: [_jsx(Text, { children: "Subtotal" }), _jsx(Text, { children: rupee(data.subtotal) })] }), _jsxs(View, { style: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 }, children: [_jsx(Text, { children: "Discount" }), _jsx(Text, { children: rupee(data.totalDiscount) })] }), _jsxs(View, { style: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 }, children: [_jsx(Text, { children: "Taxable" }), _jsx(Text, { children: rupee(data.taxableAmount) })] }), _jsxs(View, { style: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 }, children: [_jsx(Text, { children: "Tax" }), _jsx(Text, { children: rupee(data.totalTax) })] }), _jsxs(View, { style: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 }, children: [_jsx(Text, { children: "Addl. charges" }), _jsx(Text, { children: rupee(data.additionalCharges) })] }), _jsxs(View, { style: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 }, children: [_jsx(Text, { children: "Tip" }), _jsx(Text, { children: rupee(data.tipAmount) })] }), _jsxs(Text, { style: styles.totalGrand, children: ["Total ", rupee(data.totalAmount)] }), _jsx(Text, { style: styles.words, children: data.amountInWords })] }), data.payments && data.payments.length > 0 ? (_jsxs(View, { style: { marginTop: 10 }, wrap: false, children: [_jsx(Text, { style: { fontSize: 8, fontWeight: 700, marginBottom: 4 }, children: "Payments" }), data.payments.map((p, i) => (_jsxs(Text, { style: { fontSize: 7, marginBottom: 2 }, children: [p.paymentMode, ": ", rupee(p.amount), p.gatewayReference ? ` · Ref ${p.gatewayReference}` : ""] }, i)))] })) : null, data.receiptFooterText ? _jsx(Text, { style: styles.footer, children: data.receiptFooterText }) : null, _jsx(Text, { style: styles.decl, children: data.declarationText })] }) }));
}
