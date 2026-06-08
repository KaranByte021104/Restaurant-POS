import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { Settings } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Toggle } from "../../components/ui/Toggle";
import { KDS_AUDIO_KEY, KDS_STATION_DEFAULT_KEY, clearKdsSession, } from "../../lib/kdsStorage";
export function KitchenSettingsPopover({ stationOptions, stationFilter, onStationDefaultChange, audioEnabled, onAudioEnabledChange, onLogout, }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
        if (!open)
            return;
        const onDown = (e) => {
            if (ref.current && !ref.current.contains(e.target))
                setOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [open]);
    function readDefaultStation() {
        try {
            return localStorage.getItem(KDS_STATION_DEFAULT_KEY) ?? "all";
        }
        catch {
            return "all";
        }
    }
    const [defaultPick, setDefaultPick] = useState(readDefaultStation);
    useEffect(() => {
        if (open)
            setDefaultPick(readDefaultStation());
    }, [open]);
    return (_jsxs("div", { className: "relative", ref: ref, children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", className: "h-10 w-10 shrink-0 p-0 text-[hsl(var(--text-muted))] hover:bg-black/[0.05] hover:text-[hsl(var(--text-primary))]", "aria-label": "KDS settings", onClick: () => setOpen((o) => !o), children: _jsx(Settings, { className: "h-5 w-5", strokeWidth: 1.75 }) }), open ? (_jsxs("div", { className: "absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 shadow-[var(--shadow-soft)]", children: [_jsx("p", { className: "mb-2 text-sm font-semibold text-[hsl(var(--text-primary))]", children: "Default station filter" }), _jsxs("select", { className: "mb-4 w-full rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface))] px-3 py-2 text-base text-[hsl(var(--text-primary))]", value: defaultPick, onChange: (e) => {
                            const v = e.target.value;
                            setDefaultPick(v);
                            localStorage.setItem(KDS_STATION_DEFAULT_KEY, v);
                            onStationDefaultChange(v);
                        }, children: [_jsx("option", { value: "all", children: "All" }), stationOptions.map((s) => (_jsx("option", { value: s, children: s }, s)))] }), _jsxs("div", { className: "mb-4 flex items-center justify-between gap-3", children: [_jsx("span", { className: "text-sm text-[hsl(var(--text-muted))]", children: "New ticket sound" }), _jsx(Toggle, { checked: audioEnabled, onChange: (v) => {
                                    onAudioEnabledChange(v);
                                    localStorage.setItem(KDS_AUDIO_KEY, v ? "1" : "0");
                                }, "aria-label": "Toggle kitchen sounds" })] }), _jsx(Button, { type: "button", variant: "secondary", className: "w-full", onClick: () => {
                            clearKdsSession();
                            onLogout();
                        }, children: "Logout KDS" }), _jsxs("p", { className: "mt-2 text-label text-[hsl(var(--text-muted))]", children: ["Current view: ", stationFilter === "all" ? "All" : stationFilter] })] })) : null] }));
}
