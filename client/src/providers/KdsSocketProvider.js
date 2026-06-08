import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext, useEffect, useState } from "react";
import { io } from "socket.io-client";
const API_ROOT = import.meta.env.VITE_API_URL ?? "http://localhost:3001";
const KdsSocketCtx = createContext(null);
export function KdsSocketProvider({ accessToken, outletId, children }) {
    const [socket, setSocket] = useState(null);
    useEffect(() => {
        if (!accessToken || !outletId) {
            setSocket((prev) => {
                prev?.disconnect();
                return null;
            });
            return;
        }
        const base = API_ROOT.replace(/\/$/, "");
        const s = io(base, {
            path: "/socket.io",
            transports: ["websocket", "polling"],
            withCredentials: true,
            auth: { token: accessToken },
        });
        const join = () => {
            s.emit("join_outlet", { outlet_id: outletId });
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
    }, [accessToken, outletId]);
    return _jsx(KdsSocketCtx.Provider, { value: socket, children: children });
}
export function useKdsSocket() {
    return useContext(KdsSocketCtx);
}
