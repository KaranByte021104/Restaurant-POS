import { getApiOrigin } from "./apiRoot";

/**
 * React-PDF `Image` is reliable for PNG / JPEG / GIF. WebP, SVG, etc. can trigger decode errors
 * (e.g. `Offset is outside the bounds of the DataView`) in the browser PDF pipeline.
 */
export function isRasterImageUrlForPdf(url: string | null | undefined): boolean {
  if (!url?.trim()) return false;
  const path = url.trim().split("?")[0]?.toLowerCase() ?? "";
  return /\.(png|jpe?g|gif)(\b|$)/.test(path);
}

/** Resolve relative `/uploads/...` paths for React-PDF Image (needs absolute CORS URL). */
export function absolutizeMediaUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  const u = url.trim();
  if (u.startsWith("http://") || u.startsWith("https://")) return u;
  const origin = getApiOrigin();
  if (!origin) return u.startsWith("/") ? u : `/${u}`;
  const path = u.startsWith("/") ? u : `/${u}`;
  return `${origin.replace(/\/$/, "")}${path}`;
}
