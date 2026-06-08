import type { FastifyInstance } from "fastify";
import { TooManyRequestsError } from "../utils/errors.js";
import { buildInvoicePayloadJson } from "./invoice-payload.service.js";
import { getCachedInvoiceJson, setCachedInvoiceJson } from "./invoice-cache.service.js";
import { generatePdfFromHtml } from "../utils/pdfGenerator.js";
import { renderInvoicePdfHtml } from "../templates/invoicePdf.html.js";

const RL_KEY = "ratelimit:invoice-pdf:";
const RL_MAX = 10;
const RL_WINDOW_SEC = 60;

async function assertInvoicePdfRateLimit(app: FastifyInstance, outletId: string): Promise<void> {
  const key = `${RL_KEY}${outletId}`;
  try {
    const n = await app.redis.incr(key);
    if (n === 1) await app.redis.expire(key, RL_WINDOW_SEC);
    if (n > RL_MAX) {
      throw new TooManyRequestsError("Invoice PDF rate limit exceeded (10 per minute per outlet).");
    }
  } catch (e) {
    if (e instanceof TooManyRequestsError) throw e;
    /* Redis down — allow PDF */
  }
}

export async function buildOrderInvoicePdf(
  app: FastifyInstance,
  outletId: string,
  orderId: string,
): Promise<{ buffer: Buffer; filename: string }> {
  await assertInvoicePdfRateLimit(app, outletId);

  let raw = await getCachedInvoiceJson(app, orderId);
  let payload: Awaited<ReturnType<typeof buildInvoicePayloadJson>>;
  if (raw) {
    try {
      payload = JSON.parse(raw) as Awaited<ReturnType<typeof buildInvoicePayloadJson>>;
    } catch {
      payload = await buildInvoicePayloadJson(app, outletId, orderId);
      await setCachedInvoiceJson(app, orderId, JSON.stringify(payload));
    }
  } else {
    payload = await buildInvoicePayloadJson(app, outletId, orderId);
    await setCachedInvoiceJson(app, orderId, JSON.stringify(payload));
  }

  const html = renderInvoicePdfHtml(payload);
  const buffer = await generatePdfFromHtml(html);
  const safe = payload.invoiceNumber.replace(/[^\w-]+/g, "_");
  return { buffer, filename: `${safe}.pdf` };
}
