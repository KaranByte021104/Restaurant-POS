import { contextBridge, ipcRenderer } from "electron";
const api = {
  getAppVersion: () => ipcRenderer.invoke("app:version") as Promise<string>,
  getApiUrl: () => ipcRenderer.invoke("config:get-api-url") as Promise<string | null>,
  saveApiUrl: (url: string) => ipcRenderer.invoke("config:save-api-url", url) as Promise<void>,
  openExternal: (url: string) => ipcRenderer.invoke("shell:open-external", url) as Promise<void>,
  openKdsWindow: () => ipcRenderer.invoke("kds:open-window") as Promise<void>,
  platform: process.platform,
};

contextBridge.exposeInMainWorld("electron", api);
