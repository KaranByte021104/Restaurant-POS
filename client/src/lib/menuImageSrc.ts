import { getApiOrigin } from "./apiRoot";

/** Resolve menu item `imageUrl` from the API for use in `<img src>`. */
export function menuItemImageSrc(imageUrl: string | null | undefined): string | undefined {
  if (!imageUrl?.trim()) return undefined;
  const s = imageUrl.trim();
  if (/^https?:\/\//i.test(s)) return s;
  const base = getApiOrigin();
  const path = s.startsWith("/") ? s : `/${s}`;
  return `${base}${path}`;
}
