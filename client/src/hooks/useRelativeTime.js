import { formatDistanceToNow, parseISO } from "date-fns";
import { useEffect, useState } from "react";
const listeners = new Set();
let intervalId = null;
function ensureInterval() {
    if (intervalId !== null)
        return;
    intervalId = setInterval(() => {
        for (const fn of listeners)
            fn();
    }, 60_000);
}
/**
 * `formatDistanceToNow` that ticks on a shared 1-minute interval so relative labels stay fresh
 * without re-rendering the whole page (Sprint 16).
 */
export function useRelativeTime(isoTimestamp) {
    const [, setTick] = useState(0);
    useEffect(() => {
        const fn = () => setTick((t) => t + 1);
        listeners.add(fn);
        ensureInterval();
        return () => {
            listeners.delete(fn);
            if (listeners.size === 0 && intervalId) {
                clearInterval(intervalId);
                intervalId = null;
            }
        };
    }, [isoTimestamp]);
    try {
        return formatDistanceToNow(parseISO(isoTimestamp), { addSuffix: true });
    }
    catch {
        return "";
    }
}
