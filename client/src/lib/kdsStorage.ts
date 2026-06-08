export const KDS_TOKEN_KEY = "kds_token";
export const KDS_REFRESH_KEY = "kds_refresh_token";
export const KDS_OUTLET_LABEL_KEY = "kds_outlet_label";
export const KDS_STATION_DEFAULT_KEY = "kds_station_default";
export const KDS_AUDIO_KEY = "kds_audio_enabled";

export type KdsJwtPayload = {
  outlet_id?: string | null;
  merchant_id?: string;
  sub?: string;
  kds_only?: boolean;
};

export function decodeJwtPayload<T = KdsJwtPayload>(jwt: string): T | null {
  try {
    const part = jwt.split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const json = atob(b64 + pad);
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function getKdsAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(KDS_TOKEN_KEY);
}

export function getKdsRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(KDS_REFRESH_KEY);
}

export function setKdsSession(tokens: { accessToken: string; refreshToken: string }) {
  localStorage.setItem(KDS_TOKEN_KEY, tokens.accessToken);
  localStorage.setItem(KDS_REFRESH_KEY, tokens.refreshToken);
}

export function clearKdsSession() {
  localStorage.removeItem(KDS_TOKEN_KEY);
  localStorage.removeItem(KDS_REFRESH_KEY);
}

export function getOutletIdFromKdsToken(): string | null {
  const t = getKdsAccessToken();
  if (!t) return null;
  const p = decodeJwtPayload(t);
  return typeof p?.outlet_id === "string" ? p.outlet_id : null;
}
