import { useEffect, useRef } from "react";
import { useKdsSocket } from "../providers/KdsSocketProvider";
export function useKdsSocketEvent(eventName, handler) {
    const socket = useKdsSocket();
    const handlerRef = useRef(handler);
    handlerRef.current = handler;
    useEffect(() => {
        if (!socket)
            return;
        const fn = (payload) => handlerRef.current(payload);
        socket.on(eventName, fn);
        return () => {
            socket.off(eventName, fn);
        };
    }, [socket, eventName]);
}
