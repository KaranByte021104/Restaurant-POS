import { app, BrowserWindow, ipcMain, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clearTerminalConfig, readTerminalConfig, writeTerminalConfig } from "./configStore.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
let mainWindow = null;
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
    const devUrl = process.env.VITE_DEV_SERVER_URL ?? "http://localhost:5173";
    const isDev = process.env.NODE_ENV === "development" ||
        Boolean(process.env.VITE_DEV_SERVER_URL);
    if (isDev) {
        void mainWindow.loadURL(devUrl);
    }
    else {
        // In packaged builds, app files live inside app.asar.
        void mainWindow.loadFile(path.join(__dirname, "../client/dist/index.html"));
    }
    mainWindow.on("closed", () => {
        mainWindow = null;
    });
}
function setupIpc() {
    ipcMain.handle("app:version", () => app.getVersion());
    ipcMain.handle("config:get-api-url", () => readTerminalConfig(app)?.apiUrl ?? null);
    ipcMain.handle("config:save-api-url", (_e, raw) => {
        const apiUrl = String(raw ?? "").trim().replace(/\/$/, "");
        if (!apiUrl) {
            clearTerminalConfig(app);
            return;
        }
        const payload = { apiUrl };
        writeTerminalConfig(app, payload);
    });
    ipcMain.handle("shell:open-external", async (_e, url) => {
        if (typeof url !== "string")
            throw new Error("Invalid URL");
        const u = new URL(url);
        if (u.protocol !== "https:")
            throw new Error("Only https URLs are allowed");
        await shell.openExternal(url);
    });
}
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    app.quit();
}
else {
    app.on("second-instance", () => {
        if (mainWindow) {
            if (mainWindow.isMinimized())
                mainWindow.restore();
            mainWindow.focus();
        }
    });
    app.whenReady().then(() => {
        setupIpc();
        createWindow();
        app.on("activate", () => {
            if (BrowserWindow.getAllWindows().length === 0)
                createWindow();
        });
    });
    app.on("window-all-closed", () => {
        if (process.platform !== "darwin")
            app.quit();
    });
}
