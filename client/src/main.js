import { jsx as _jsx } from "react/jsx-runtime";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App";
import { queryClient } from "./lib/queryClient";
import { ToastProvider } from "./providers/ToastProvider";
import "./index.css";
function AppRouter({ children }) {
    const useHash = typeof window !== "undefined" && window.electron != null;
    if (useHash) {
        return _jsx(HashRouter, { children: children });
    }
    return _jsx(BrowserRouter, { children: children });
}
ReactDOM.createRoot(document.getElementById("root")).render(_jsx(React.StrictMode, { children: _jsx(QueryClientProvider, { client: queryClient, children: _jsx(AppRouter, { children: _jsx(ToastProvider, { children: _jsx(App, {}) }) }) }) }));
