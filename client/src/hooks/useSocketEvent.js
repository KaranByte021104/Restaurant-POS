import { useEffect, useRef } from "react";
import { useOutletSocket } from "../providers/SocketProvider";
export function useSocketEvent(eventName, handler) {
    const socket = useOutletSocket();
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
