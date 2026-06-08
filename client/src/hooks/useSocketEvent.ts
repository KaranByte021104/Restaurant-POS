import { useEffect, useRef } from "react";
import { useOutletSocket } from "../providers/SocketProvider";

export function useSocketEvent<T = unknown>(eventName: string, handler: (payload: T) => void) {
  const socket = useOutletSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!socket) return;
    const fn = (payload: T) => handlerRef.current(payload);
    socket.on(eventName, fn);
    return () => {
      socket.off(eventName, fn);
    };
  }, [socket, eventName]);
}
