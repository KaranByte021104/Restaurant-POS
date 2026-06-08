import { app, BrowserWindow, ipcMain, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clearTerminalConfig, readTerminalConfig, writeTerminalConfig, type TerminalConfig } from "./configStore.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let kdsWindow: BrowserWindow | null = null;

function isDev() {
  return process.env.NODE_ENV === "development" || Boolean(process.env.VITE_DEV_SERVER_URL);
}

function devBaseUrl() {
  return (process.env.VITE_DEV_SERVER_URL ?? "http://localhost:5173").replace(/\/$/, "");
}

function appIndexFilePath() {
  return path.join(__dirname, "../client/dist/index.html");
}

function appIndexFileUrl() {
  // Using file:// URL allows adding a hash route reliably.
  return new URL(`file://${appIndexFilePath().replace(/\\/g, "/")}`);
}

async function loadRoute(win: BrowserWindow, hashRoute: string) {
  const hash = hashRoute.startsWith("#") ? hashRoute : `#${hashRoute.startsWith("/") ? "" : "/"}${hashRoute}`;
  if (isDev()) {
    await win.loadURL(`${devBaseUrl()}/${hash}`);
    return;
  }
  const u = appIndexFileUrl();
  u.hash = hash;
  await win.loadURL(u.toString());
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 768,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    autoHideMenuBar: true,
    title: "Restaurant POS",
  });

  void loadRoute(mainWindow, "/");
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function openKdsWindow() {
  if (kdsWindow && !kdsWindow.isDestroyed()) {
    if (kdsWindow.isMinimized()) kdsWindow.restore();
    kdsWindow.focus();
    return;
  }

  kdsWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 700,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    autoHideMenuBar: true,
    title: "Kitchen Display (KDS)",
  });

  void loadRoute(kdsWindow, "/kitchen");

  kdsWindow.on("closed", () => {
    kdsWindow = null;
  });
}

function setupIpc() {
  ipcMain.handle("app:version", () => app.getVersion());
  ipcMain.handle("config:get-api-url", () => readTerminalConfig(app)?.apiUrl ?? null);
  ipcMain.handle("config:save-api-url", (_e, raw: unknown) => {
    const apiUrl = String(raw ?? "").trim().replace(/\/$/, "");
    if (!apiUrl) {
      clearTerminalConfig(app);
      return;
    }
    const payload: TerminalConfig = { apiUrl };
    writeTerminalConfig(app, payload);
  });
  ipcMain.handle("shell:open-external", async (_e, url: unknown) => {
    if (typeof url !== "string") throw new Error("Invalid URL");
    const u = new URL(url);
    if (u.protocol !== "https:") throw new Error("Only https URLs are allowed");
    await shell.openExternal(url);
  });
  ipcMain.handle("kds:open-window", () => {
    openKdsWindow();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    setupIpc();
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
