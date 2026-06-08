interface ElectronBridge {
  getAppVersion: () => Promise<string>;
  getApiUrl: () => Promise<string | null>;
  saveApiUrl: (url: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  openKdsWindow: () => Promise<void>;
  platform: string;
}

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}

export {};
