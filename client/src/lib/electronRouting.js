/** Electron renderer uses HashRouter; use these instead of raw `location.pathname` / `assign`. */
export function isElectronClient() {
    return typeof window !== "undefined" && window.electron != null;
}
/** Route path as the app sees it (matches React Router), including under HashRouter. */
export function browserAppPath() {
    if (typeof window === "undefined")
        return "/";
    if (isElectronClient()) {
        const raw = window.location.hash.replace(/^#/, "") || "/";
        const q = raw.indexOf("?");
        return q >= 0 ? raw.slice(0, q) : raw;
    }
    return window.location.pathname || "/";
}
export function redirectAssignPath(path) {
    if (typeof window === "undefined")
        return;
    const normalized = path.startsWith("/") ? path : `/${path}`;
    if (isElectronClient()) {
        window.location.hash = `#${normalized}`;
        return;
    }
    window.location.assign(normalized);
}
