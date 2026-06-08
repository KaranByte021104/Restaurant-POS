import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";
export function DropdownMenu({ trigger, items, align = "right", direction = "auto", side = "default" }) {
    const [open, setOpen] = useState(false);
    const [menuStyle, setMenuStyle] = useState({});
    const ref = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);
    useLayoutEffect(() => {
        if (!open)
            return;
        const btn = triggerRef.current;
        if (!btn)
            return;
        const place = () => {
            const rect = btn.getBoundingClientRect();
            const menuWidth = Math.max(176, menuRef.current?.offsetWidth ?? 176);
            const menuHeight = Math.max(44, menuRef.current?.offsetHeight ?? items.length * 38 + 12);
            const margin = 8;
            const gap = 6;
            let left = 0;
            if (side === "left") {
                left = rect.left - menuWidth - gap;
            }
            else if (align === "right") {
                left = rect.right - menuWidth;
            }
            else {
                left = rect.left;
            }
            left = Math.min(Math.max(margin, left), window.innerWidth - menuWidth - margin);
            const belowY = rect.bottom + gap;
            const aboveY = rect.top - menuHeight - gap;
            let top = belowY;
            if (direction === "up") {
                top = aboveY;
            }
            else if (direction === "down") {
                top = belowY;
            }
            else {
                const spaceBelow = window.innerHeight - rect.bottom;
                const spaceAbove = rect.top;
                top = spaceBelow >= menuHeight || spaceBelow >= spaceAbove ? belowY : aboveY;
            }
            top = Math.min(Math.max(margin, top), window.innerHeight - menuHeight - margin);
            setMenuStyle({ position: "fixed", top, left, zIndex: 320 });
        };
        place();
        const raf1 = window.requestAnimationFrame(place);
        const raf2 = window.requestAnimationFrame(place);
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        return () => {
            window.cancelAnimationFrame(raf1);
            window.cancelAnimationFrame(raf2);
            window.removeEventListener("resize", place);
            window.removeEventListener("scroll", place, true);
        };
    }, [open, items.length, direction, side, align]);
    useEffect(() => {
        if (!open)
            return;
        const onDown = (e) => {
            const target = e.target;
            if (ref.current?.contains(target))
                return;
            if (menuRef.current?.contains(target))
                return;
            setOpen(false);
        };
        const onKeyDown = (e) => {
            if (e.key === "Escape")
                setOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open]);
    return (_jsxs("div", { className: "relative inline-flex", ref: ref, children: [_jsx("button", { ref: triggerRef, type: "button", className: "inline-flex rounded-lg p-1 text-muted hover:bg-surface hover:text-primary", "aria-expanded": open, "aria-haspopup": "menu", "aria-label": "More actions", onClick: () => setOpen((v) => !v), children: trigger }), open && typeof document !== "undefined"
                ? createPortal(_jsx("ul", { ref: menuRef, role: "menu", style: menuStyle, className: cn("min-w-[11rem] rounded-xl border border-border/80 bg-card py-1.5 shadow-xl"), children: items.map((it, i) => (_jsx("li", { role: "none", className: cn(i > 0 && "border-t border-border/70"), children: _jsxs("button", { type: "button", role: "menuitem", disabled: it.disabled, title: it.title, className: cn("flex w-full items-center gap-2.5 px-3 py-2 text-left text-body transition-colors", it.destructive ? "text-danger hover:bg-danger/10" : "text-primary hover:bg-surface/70", it.disabled && "cursor-not-allowed opacity-50"), onClick: () => {
                                if (it.disabled)
                                    return;
                                it.onClick();
                                setOpen(false);
                            }, children: [it.icon ? _jsx("span", { className: "inline-flex h-4 w-4 shrink-0 items-center justify-center text-muted", children: it.icon }) : null, it.label] }) }, i))) }), document.body)
                : null] }));
}
