import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { getSocketIoBaseUrl } from "../lib/apiRoot";
import { useAuthStore } from "../stores/auth";
import { useEffectiveOutletId } from "../hooks/useEffectiveOutletId";
const SocketCtx = createContext(null);
export function SocketProvider({ children }) {
    const outletId = useEffectiveOutletId();
    const accessToken = useAuthStore((s) => s.accessToken);
    const role = useAuthStore((s) => s.user?.role);
    const merchantId = useAuthStore((s) => s.user?.merchant_id);
    const [socket, setSocket] = useState(null);
    useEffect(() => {
        const canConnect = Boolean(accessToken && (outletId || role === "owner"));
        if (!canConnect) {
            setSocket((prev) => {
                prev?.disconnect();
                return null;
            });
            return;
        }
        const base = getSocketIoBaseUrl().replace(/\/$/, "");
        const s = io(base, {
            path: "/socket.io",
            transports: ["websocket", "polling"],
            withCredentials: true,
            auth: { token: accessToken },
        });
        const join = () => {
            if (outletId) {
                s.emit("join_outlet", { outlet_id: outletId, role: role ?? undefined });
            }
            if (role === "owner" && merchantId) {
                s.emit("join_merchant", { merchant_id: merchantId, role: "owner" });
            }
        };
        s.on("connect", join);
        if (s.connected)
            join();
        setSocket(s);
        return () => {
            s.off("connect", join);
            s.disconnect();
            setSocket(null);
        };
    }, [outletId, accessToken, role, merchantId]);
    return _jsx(SocketCtx.Provider, { value: socket, children: children });
}
export function useOutletSocket() {
    return useContext(SocketCtx);
}
