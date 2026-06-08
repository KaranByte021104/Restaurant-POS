import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import type { InvoiceDataPdf } from "../types/invoicePdf";
import { ensurePdfFonts, pdfFontFamily } from "../lib/pdf";
import { absolutizeMediaUrl, isRasterImageUrlForPdf } from "../lib/mediaUrl";

const rupee = (n: number) =>
  `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;

/** Keeps whole words — avoids "Burg-" / "Ahmed-" when the layout briefly mis-measures width. */
function hyphenateWordOnlyAtSpaces(word: string): string[] {
  return [word];
}

function buildStyles(ff: "PdfSans" | "Helvetica") {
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

export function InvoiceDocument({ data }: { data: InvoiceDataPdf }) {
  ensurePdfFonts();
  const styles = buildStyles(pdfFontFamily);
  const logoUrl = absolutizeMediaUrl(data.merchantLogoUrl);
  const logoForPdf = logoUrl && isRasterImageUrlForPdf(data.merchantLogoUrl) ? logoUrl : null;

  const lineRows = data.lineItems.map((it, i) => {
    const ratePct = it.igstRate > 0.001 ? it.igstRate : it.cgstRate + it.sgstRate;
    const desc = [it.itemName, it.variantName ? `(${it.variantName})` : "", it.addons ? `\n${it.addons}` : ""]
      .filter(Boolean)
      .join(" ");
    return (
      <View key={i} style={[styles.tr, i % 2 === 1 ? styles.trAlt : {}]} wrap={false}>
        <Text style={[styles.td, COLS.sr]}>{i + 1}</Text>
        <Text style={[styles.td, COLS.desc]}>{desc}</Text>
        <Text style={[styles.td, COLS.hsn]}>{it.hsnCode ?? "—"}</Text>
        <Text style={[styles.td, COLS.qty]}>{it.quantity}</Text>
        <Text style={[styles.td, COLS.rate]}>{rupee(it.unitPrice)}</Text>
        <Text style={[styles.td, COLS.disc]}>{rupee(it.discountAmount)}</Text>
        <Text style={[styles.td, COLS.taxable]}>{rupee(it.taxableAmount)}</Text>
        <Text style={[styles.td, COLS.gstrate]}>{ratePct.toFixed(2)}%</Text>
        <Text style={[styles.td, COLS.cgst]}>{rupee(it.cgstAmount)}</Text>
        <Text style={[styles.td, COLS.sgst]}>{rupee(it.sgstAmount)}</Text>
        <Text style={[styles.td, COLS.igst]}>{rupee(it.igstAmount)}</Text>
        <Text style={[styles.td, COLS.tot]}>{rupee(it.lineTotal)}</Text>
      </View>
    );
  });

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.brandBlock}>
              {logoForPdf ? (
                <Image src={logoForPdf} style={styles.logo} />
              ) : (
                <View style={styles.logoSpacer} />
              )}
              <View style={styles.brandTextCol}>
                <Text style={styles.bizName} hyphenationCallback={hyphenateWordOnlyAtSpaces}>
                  {data.merchantBusinessName}
                </Text>
                {data.merchantTradeName && data.merchantTradeName !== data.merchantBusinessName ? (
                  <Text style={styles.tradeName} hyphenationCallback={hyphenateWordOnlyAtSpaces}>
                    {data.merchantTradeName}
                  </Text>
                ) : null}
                <Text style={styles.addr} hyphenationCallback={hyphenateWordOnlyAtSpaces}>
                  {data.outletAddress.replace(/\n/g, " · ")}
                </Text>
                {data.outletPhone ? (
                  <Text style={styles.addr} hyphenationCallback={hyphenateWordOnlyAtSpaces}>
                    Ph: {data.outletPhone}
                  </Text>
                ) : null}
                {data.outletGstin ? (
                  <Text style={styles.addr} hyphenationCallback={hyphenateWordOnlyAtSpaces}>
                    GSTIN: {data.outletGstin}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.taxInvoice}>TAX INVOICE</Text>
          </View>
        </View>

        <View style={styles.row2}>
          <View style={styles.col}>
            <Text style={styles.label}>Invoice No.</Text>
            <Text style={styles.val}>{data.invoiceNumber}</Text>
            <Text style={[styles.label, { marginTop: 4 }]}>Invoice date</Text>
            <Text style={styles.val}>{data.invoiceDate}</Text>
            <Text style={[styles.label, { marginTop: 4 }]}>Service</Text>
            <Text style={styles.val}>{data.serviceMode}</Text>
            <Text style={[styles.label, { marginTop: 4 }]}>Table / mode</Text>
            <Text style={styles.val}>{data.tableName ?? data.serviceMode}</Text>
            {data.staffName ? (
              <>
                <Text style={[styles.label, { marginTop: 4 }]}>Staff</Text>
                <Text style={styles.val}>{data.staffName}</Text>
              </>
            ) : null}
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Customer</Text>
            <Text style={styles.val}>{data.customerName ?? "—"}</Text>
            {data.customerMobile ? (
              <>
                <Text style={[styles.label, { marginTop: 4 }]}>Mobile</Text>
                <Text style={styles.val}>{data.customerMobile}</Text>
              </>
            ) : null}
            {data.customerGstin ? (
              <>
                <Text style={[styles.label, { marginTop: 4 }]}>GSTIN</Text>
                <Text style={styles.val}>{data.customerGstin}</Text>
              </>
            ) : null}
            {data.customerAddress ? (
              <>
                <Text style={[styles.label, { marginTop: 4 }]}>Address</Text>
                <Text style={styles.val}>{data.customerAddress}</Text>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.tableHeader} wrap={false}>
          <Text style={[styles.th, COLS.sr]}>Sr</Text>
          <Text style={[styles.th, COLS.desc]}>Description</Text>
          <Text style={[styles.th, COLS.hsn]}>HSN</Text>
          <Text style={[styles.th, COLS.qty]}>Qty</Text>
          <Text style={[styles.th, COLS.rate]}>Rate</Text>
          <Text style={[styles.th, COLS.disc]}>Disc.</Text>
          <Text style={[styles.th, COLS.taxable]}>Taxable</Text>
          <Text style={[styles.th, COLS.gstrate]}>GST%</Text>
          <Text style={[styles.th, COLS.cgst]}>CGST</Text>
          <Text style={[styles.th, COLS.sgst]}>SGST</Text>
          <Text style={[styles.th, COLS.igst]}>IGST</Text>
          <Text style={[styles.th, COLS.tot]}>Total</Text>
        </View>
        {lineRows}

        <View style={styles.totalsBox}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text>Subtotal</Text>
            <Text>{rupee(data.subtotal)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
            <Text>Discount</Text>
            <Text>{rupee(data.totalDiscount)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
            <Text>Taxable</Text>
            <Text>{rupee(data.taxableAmount)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
            <Text>Tax</Text>
            <Text>{rupee(data.totalTax)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
            <Text>Addl. charges</Text>
            <Text>{rupee(data.additionalCharges)}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2 }}>
            <Text>Tip</Text>
            <Text>{rupee(data.tipAmount)}</Text>
          </View>
          <Text style={styles.totalGrand}>Total {rupee(data.totalAmount)}</Text>
          <Text style={styles.words}>{data.amountInWords}</Text>
        </View>

        {data.payments && data.payments.length > 0 ? (
          <View style={{ marginTop: 10 }} wrap={false}>
            <Text style={{ fontSize: 8, fontWeight: 700, marginBottom: 4 }}>Payments</Text>
            {data.payments.map((p, i) => (
              <Text key={i} style={{ fontSize: 7, marginBottom: 2 }}>
                {p.paymentMode}: {rupee(p.amount)}
                {p.gatewayReference ? ` · Ref ${p.gatewayReference}` : ""}
              </Text>
            ))}
          </View>
        ) : null}

        {data.receiptFooterText ? <Text style={styles.footer}>{data.receiptFooterText}</Text> : null}
        <Text style={styles.decl}>{data.declarationText}</Text>
      </Page>
    </Document>
  );
}
