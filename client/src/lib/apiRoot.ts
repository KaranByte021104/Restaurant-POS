/**
 * Central place for API / Socket / static asset origins.
 * - With `VITE_API_URL`, all traffic targets that host.
 * - Without it (local dev): REST uses relative `/api/v1` (Vite proxy); assets & default
 *   image host use `http://localhost:3001`; Socket.IO uses the page origin (Vite proxies `/socket.io`).
 */

function electronApiRoot(): string {
  if (typeof window === "undefined") return "";
  if (!window.electron) return "";
  return localStorage.getItem("pos:api-url")?.trim().replace(/\/$/, "") ?? "";
}

function configuredRoot(): string {
  const fromElectron = electronApiRoot();
  if (fromElectron) return fromElectron;
  return import.meta.env.VITE_API_URL?.trim().replace(/\/$/, "") ?? "";
}

/** `GET /api/v1/...` base for axios — relative when using the Vite proxy. */
export function getApiV1Base(): string {
  const root = configuredRoot();
  if (!root) return "/api/v1";
  // Avoid `.../api/v1/api/v1/...` when env is already the full API base (common misconfiguration).
  if (/\/api\/v1$/i.test(root)) return root;
  return `${root}/api/v1`;
}

/**
 * Origin of the backend (no path). Used for resolving relative media paths (e.g. menu images).
 * In dev without `VITE_API_URL`, points at the Fastify server so `/uploads/...` works without a Vite proxy.
 */
export function getApiOrigin(): string {
  const root = configuredRoot();
  if (root) return root;
  if (import.meta.env.DEV) return "http://localhost:3001";
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

/** Socket.IO `io()` URL: same host as the page when proxied; explicit backend when `VITE_API_URL` is set. */
export function getSocketIoBaseUrl(): string {
  const root = configuredRoot();
  if (root) return root;
  if (typeof window !== "undefined") return window.location.origin;
  return "http://localhost:3001";
}
