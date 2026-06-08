const STORAGE_KEY = "pos:print:settings";

export type PrintSettings = {
  autoPrintKot: boolean;
  autoPrintReceipt: boolean;
  kotStationFilter: string;
};

const defaults: PrintSettings = {
  autoPrintKot: false,
  autoPrintReceipt: false,
  kotStationFilter: "",
};

export function getPrintSettings(): PrintSettings {
  if (typeof window === "undefined") return { ...defaults };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaults };
    const p = JSON.parse(raw) as Partial<PrintSettings>;
    return {
      autoPrintKot: Boolean(p.autoPrintKot),
      autoPrintReceipt: Boolean(p.autoPrintReceipt),
      kotStationFilter: typeof p.kotStationFilter === "string" ? p.kotStationFilter : "",
    };
  } catch {
    return { ...defaults };
  }
}

export function savePrintSettings(patch: Partial<PrintSettings>): PrintSettings {
  const next = { ...getPrintSettings(), ...patch };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}
