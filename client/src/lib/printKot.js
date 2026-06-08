import { createRoot } from "react-dom/client";
import { StrictMode } from "react";
import { createElement } from "react";
import { KotPrintLayout } from "../pdf/KotPrintLayout";
import { getPrintSettings } from "./printSettings";
/**
 * Renders KOT HTML in a hidden iframe and opens the print dialog (Sprint 18).
 */
export function renderKotToIframe(data, options) {
    return new Promise((resolve, reject) => {
        const filter = getPrintSettings().kotStationFilter.trim();
        if (filter) {
            const have = (data.station ?? "Main").trim();
            if (have !== filter) {
                resolve();
                return;
            }
        }
        const iframe = document.createElement("iframe");
        iframe.setAttribute("aria-hidden", "true");
        Object.assign(iframe.style, {
            position: "fixed",
            right: "0",
            bottom: "0",
            width: "0",
            height: "0",
            border: "none",
            visibility: "hidden",
        });
        document.body.appendChild(iframe);
        const doc = iframe.contentDocument;
        const win = iframe.contentWindow;
        if (!doc || !win) {
            iframe.remove();
            reject(new Error("Could not access print frame"));
            return;
        }
        doc.open();
        doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>KOT</title></head><body><div id="kot-root"></div></body></html>`);
        doc.close();
        const mount = doc.getElementById("kot-root");
        if (!mount) {
            iframe.remove();
            reject(new Error("Print mount missing"));
            return;
        }
        let root = createRoot(mount);
        root.render(createElement(StrictMode, null, createElement(KotPrintLayout, {
            data,
            anyUrgent: options?.anyUrgent ?? false,
        })));
        const cleanup = () => {
            try {
                root?.unmount();
            }
            catch {
                /* ignore */
            }
            root = null;
            if (iframe.parentNode)
                iframe.parentNode.removeChild(iframe);
        };
        const runPrint = () => {
            try {
                win.focus();
                win.print();
            }
            catch (e) {
                cleanup();
                reject(e instanceof Error ? e : new Error(String(e)));
                return;
            }
            win.addEventListener("afterprint", () => {
                cleanup();
                resolve();
            }, { once: true });
            window.setTimeout(() => {
                cleanup();
                resolve();
            }, 2000);
        };
        win.addEventListener("load", () => {
            window.requestAnimationFrame(() => {
                window.setTimeout(runPrint, 150);
            });
        }, { once: true });
        if (doc.readyState === "complete") {
            window.requestAnimationFrame(() => {
                window.setTimeout(runPrint, 150);
            });
        }
    });
}
