import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";

const API_ROOT = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

const KdsSocketCtx = createContext<Socket | null>(null);

type Props = {
  accessToken: string;
  outletId: string;
  children: ReactNode;
};

export function KdsSocketProvider({ accessToken, outletId, children }: Props) {
  const [socket, setSocket] = useState<Socket | null>(null);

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
    if (s.connected) join();

    setSocket(s);
    return () => {
      s.off("connect", join);
      s.disconnect();
      setSocket(null);
    };
  }, [accessToken, outletId]);

  return <KdsSocketCtx.Provider value={socket}>{children}</KdsSocketCtx.Provider>;
}

export function useKdsSocket() {
  return useContext(KdsSocketCtx);
}
