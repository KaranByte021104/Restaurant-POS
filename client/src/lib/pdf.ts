import { pdf, Font } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import { downloadFile } from "./download";
/** WOFF (not WOFF2): fontkit in `@react-pdf/renderer` often throws `DataView` OOB errors on WOFF2 in the browser. */
import dmSansLatin400 from "@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url";
import dmSansLatin400Italic from "@fontsource/dm-sans/files/dm-sans-latin-400-italic.woff?url";
import dmSansLatin700 from "@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url";
import dmSansLatin700Italic from "@fontsource/dm-sans/files/dm-sans-latin-700-italic.woff?url";

let fontsRegistered = false;

/** Helvetica if custom fonts fail to register. */
export let pdfFontFamily: "PdfSans" | "Helvetica" = "Helvetica";

/**
 * DM Sans for print clarity (Sprint 18). Uses **woff** from `@fontsource/dm-sans` (bundled by Vite).
 */
export function ensurePdfFonts(): void {
  if (fontsRegistered) return;
  fontsRegistered = true;
  try {
    Font.register({
      family: "PdfSans",
      fonts: [
        { src: dmSansLatin400, fontWeight: 400 },
        { src: dmSansLatin400Italic, fontWeight: 400, fontStyle: "italic" },
        { src: dmSansLatin700, fontWeight: 700 },
        { src: dmSansLatin700Italic, fontWeight: 700, fontStyle: "italic" },
      ],
    });
    pdfFontFamily = "PdfSans";
  } catch {
    pdfFontFamily = "Helvetica";
  }
}

/**
 * Renders a React-PDF document element to a blob and triggers download (Sprint 18).
 */
export async function generateAndDownloadPdf(document: ReactElement, filename: string): Promise<void> {
  ensurePdfFonts();
  const blob = await pdf(document).toBlob();
  downloadFile(blob, filename);
}

/** Renders a React-PDF document element to a blob. */
export async function generatePdfBlob(document: ReactElement): Promise<Blob> {
  ensurePdfFonts();
  return pdf(document).toBlob();
}

/** Opens a PDF blob in a new tab so browser viewer offers print/download choices. */
export function openPdfBlobInNewTab(blob: Blob): boolean {
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) {
    URL.revokeObjectURL(url);
    return false;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
