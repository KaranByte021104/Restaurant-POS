import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { ValidationError } from "../utils/errors.js";
import { uploadFile } from "./storageService.js";

const MENU_ITEM_IMAGE_DIR = join(process.cwd(), "uploads", "menu-items");

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  /** Windows / some browsers for .jfif */
  "image/jfif": "jpg",
  "image/pjpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const MAX_BYTES = 5 * 1024 * 1024;

export function menuItemImageDir() {
  return MENU_ITEM_IMAGE_DIR;
}

const FILENAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/i;

export function assertSafeMenuItemFilename(filename: string): string {
  if (!FILENAME_RE.test(filename)) {
    throw new ValidationError("Invalid file name.");
  }
  return filename;
}

/** Public URL path we store on `MenuItem.imageUrl` (resolved by the client with `VITE_API_URL`). */
export function menuItemImagePublicPath(filename: string): string {
  return `/api/v1/files/menu-items/${assertSafeMenuItemFilename(filename)}`;
}

export function isStoredMenuItemImagePath(s: string): boolean {
  return /^\/api\/v1\/files\/menu-items\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/i.test(
    s.trim(),
  );
}

function extFromOriginalName(originalName: string | undefined): string | undefined {
  if (!originalName) return undefined;
  const lower = originalName.toLowerCase();
  if (/\.(jpe?g|jfif)$/i.test(lower)) return "jpg";
  if (lower.endsWith(".png")) return "png";
  if (lower.endsWith(".webp")) return "webp";
  if (lower.endsWith(".gif")) return "gif";
  return undefined;
}

/**
 * Store menu item image bytes on R2 (when configured) or local disk; returns the value for `MenuItem.imageUrl`.
 */
export async function uploadMenuItemImageBuffer(
  outletId: string,
  itemId: string,
  buffer: Buffer,
  mimetype: string,
  originalName?: string,
): Promise<string> {
  let ext = MIME_TO_EXT[mimetype];
  if (!ext) {
    ext = extFromOriginalName(originalName);
  }
  if (!ext) {
    throw new ValidationError("Image must be JPEG, PNG, WebP, or GIF.");
  }
  if (buffer.length > MAX_BYTES) {
    throw new ValidationError("Image must be 5 MB or smaller.");
  }
  const safeExt = ext === "jpg" ? "jpg" : ext;

  if (config.r2) {
    const segment = itemId === "upload" ? `upload/${randomUUID()}` : `${itemId}/${Date.now()}`;
    const key = `menu/${outletId}/${segment}.${safeExt}`;
    return uploadFile(buffer, key, mimetype);
  }

  return menuItemImagePublicPath(await saveMenuItemUpload(buffer, mimetype, originalName));
}

export async function saveMenuItemUpload(
  buffer: Buffer,
  mimetype: string,
  originalName?: string,
): Promise<string> {
  let ext = MIME_TO_EXT[mimetype];
  if (!ext) {
    ext = extFromOriginalName(originalName);
  }
  if (!ext) {
    throw new ValidationError("Image must be JPEG, PNG, WebP, or GIF.");
  }
  if (buffer.length > MAX_BYTES) {
    throw new ValidationError("Image must be 5 MB or smaller.");
  }
  const safeExt = ext === "jpg" ? "jpg" : ext;
  const name = `${randomUUID()}.${safeExt}`;
  await mkdir(MENU_ITEM_IMAGE_DIR, { recursive: true });
  await writeFile(join(MENU_ITEM_IMAGE_DIR, name), buffer);
  return name;
}

export function contentTypeForFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
}
