import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { registerOfflineRuntime } from "../lib/registerOffline";
/** Wires Electron IPC → Zustand + TanStack reconciliation (no UI). */
export function OfflineBootstrap() {
    const queryClient = useQueryClient();
    useEffect(() => registerOfflineRuntime(queryClient), [queryClient]);
    return null;
}
