import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiProxy = {
    "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
    },
    "/socket.io": {
        target: "http://127.0.0.1:3001",
        ws: true,
    },
};
export default defineConfig({
    /** Load `VITE_*` from repo root `.env` (monorepo) so the client hits the real API port. */
    envDir: path.resolve(__dirname, ".."),
    plugins: [react()],
    server: {
        /** Must stay aligned with `CLIENT_URL` in repo `.env` (CORS). */
        port: 5173,
        strictPort: true,
        proxy: { ...apiProxy },
    },
    preview: {
        proxy: { ...apiProxy },
    },
    resolve: {
        /** Prefer TS sources over stale co-located `.js` emit (same basename shadows `.tsx` if `.js` is first). */
        extensions: [".mjs", ".mts", ".ts", ".tsx", ".jsx", ".js", ".json"],
        alias: {
            "@": path.resolve(__dirname, "src"),
        },
    },
});
