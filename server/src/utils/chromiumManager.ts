import puppeteer, { type Browser } from "puppeteer-core";
import chromium from "@sparticuz/chromium";

/**
 * Singleton headless Chromium for server-side PDFs (Sprint 18).
 * On Windows/macOS dev, set `CHROME_PATH` or `PUPPETEER_EXECUTABLE_PATH` to a Chrome/Chromium binary if needed.
 */
export class ChromiumManager {
  private static browser: Browser | null = null;

  static async getInstance(): Promise<Browser> {
    if (this.browser?.connected) return this.browser;
    this.browser = await this.launchFresh();
    return this.browser;
  }

  static async restart(): Promise<Browser> {
    try {
      await this.browser?.close();
    } catch {
      /* ignore */
    }
    this.browser = null;
    this.browser = await this.launchFresh();
    return this.browser;
  }

  static async shutdown(): Promise<void> {
    try {
      await this.browser?.close();
    } catch {
      /* ignore */
    }
    this.browser = null;
  }

  private static async launchFresh(): Promise<Browser> {
    const envPath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
    let executablePath = envPath ?? "";
    if (!executablePath) {
      if (process.platform === "win32") {
        executablePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
      } else {
        executablePath = await chromium.executablePath();
      }
    }

    const useSparticuzArgs = process.platform === "linux" && !envPath;
    const args = useSparticuzArgs
      ? [...chromium.args, "--disable-dev-shm-usage"]
      : ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"];

    return puppeteer.launch({
      headless: true,
      executablePath,
      args,
    });
  }
}
