import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App";
import { queryClient } from "./lib/queryClient";
import { ToastProvider } from "./providers/ToastProvider";
import "./index.css";

function AppRouter({ children }: { children: React.ReactNode }) {
  const useHash =
    typeof window !== "undefined" && window.electron != null;
  if (useHash) {
    return <HashRouter>{children}</HashRouter>;
  }
  return <BrowserRouter>{children}</BrowserRouter>;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppRouter>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AppRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);