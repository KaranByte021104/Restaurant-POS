import { ChromiumManager } from "./chromiumManager.js";

/**
 * Renders HTML to a PDF buffer using a shared Chromium instance (Sprint 18).
 * On failure (e.g. crashed browser), restarts Chromium once and retries.
 */
export async function generatePdfFromHtml(htmlContent: string): Promise<Buffer> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const browser = await ChromiumManager.getInstance();
      const page = await browser.newPage();
      try {
        await page.setContent(htmlContent, { waitUntil: "domcontentloaded" });
        const buf = await page.pdf({
          format: "A4",
          printBackground: true,
          margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" },
        });
        return Buffer.from(buf);
      } finally {
        await page.close().catch(() => undefined);
      }
    } catch (err) {
      lastErr = err;
      await ChromiumManager.restart();
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
