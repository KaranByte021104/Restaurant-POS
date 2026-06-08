import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { App } from "electron";

export type TerminalConfig = {
  apiUrl: string;
};

const CONFIG_FILENAME = "config.json";

function configPath(app: App): string {
  return path.join(app.getPath("userData"), CONFIG_FILENAME);
}

export function readTerminalConfig(app: App): TerminalConfig | null {
  const p = configPath(app);
  if (!existsSync(p)) return null;
  try {
    const raw = readFileSync(p, "utf8");
    const data = JSON.parse(raw) as TerminalConfig;
    if (!data?.apiUrl) return null;
    return data;
  } catch {
    return null;
  }
}

export function writeTerminalConfig(app: App, cfg: TerminalConfig): void {
  const dir = app.getPath("userData");
  mkdirSync(dir, { recursive: true });
  writeFileSync(configPath(app), JSON.stringify(cfg, null, 2), "utf8");
}

export function clearTerminalConfig(app: App): void {
  const p = configPath(app);
  if (existsSync(p)) {
    try {
      unlinkSync(p);
    } catch {
      /* ignore */
    }
  }
}
