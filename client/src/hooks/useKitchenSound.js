import { useCallback, useRef } from "react";
/**
 * Short oscillator ping for new tickets. Call `prime()` on first user gesture
 * (browser AudioContext policy), then `playPing()` after that.
 */
export function useKitchenSound(enabled) {
    const ctxRef = useRef(null);
    const prime = useCallback(() => {
        if (ctxRef.current)
            return;
        try {
            ctxRef.current = new AudioContext();
        }
        catch {
            /* ignore */
        }
    }, []);
    const playPing = useCallback(() => {
        if (!enabled)
            return;
        const ctx = ctxRef.current;
        if (!ctx || ctx.state === "suspended") {
            void ctx?.resume().catch(() => { });
        }
        if (!ctxRef.current)
            return;
        const c = ctxRef.current;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(c.destination);
        const t = c.currentTime;
        osc.start(t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.stop(t + 0.15);
    }, [enabled]);
    return { prime, playPing };
}
