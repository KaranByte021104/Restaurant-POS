import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";
import { Input } from "./Input";
/** Searchable multi-select with tag chips (Sprint 14). */
export function MultiSelectSearch({ options, selectedIds, onChange, placeholder = "Search…", className, }) {
    const [q, setQ] = useState("");
    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
    const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
    const filtered = useMemo(() => {
        const qq = q.trim().toLowerCase();
        if (!qq)
            return options.filter((o) => !selectedSet.has(o.id)).slice(0, 40);
        return options.filter((o) => !selectedSet.has(o.id) && o.label.toLowerCase().includes(qq)).slice(0, 40);
    }, [options, q, selectedSet]);
    const add = (id) => {
        if (selectedSet.has(id))
            return;
        onChange([...selectedIds, id]);
        setQ("");
    };
    const remove = (id) => {
        onChange(selectedIds.filter((x) => x !== id));
    };
    return (_jsxs("div", { className: cn("space-y-2", className), children: [_jsx(Input, { value: q, onChange: (e) => setQ(e.target.value), placeholder: placeholder }), filtered.length > 0 ? (_jsx("ul", { className: "max-h-48 overflow-y-auto rounded-lg border border-border bg-card p-1", role: "listbox", children: filtered.map((o) => (_jsx("li", { children: _jsxs("button", { type: "button", className: "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body hover:bg-surface", onClick: () => add(o.id), children: [_jsx("span", { className: "flex h-4 w-4 shrink-0 items-center justify-center rounded border border-border bg-card", "aria-hidden": true }), _jsx("span", { className: "min-w-0 truncate", children: o.label })] }) }, o.id))) })) : q.trim() ? (_jsx("p", { className: "text-label text-muted", children: "No matches." })) : null, selectedIds.length > 0 ? (_jsx("div", { className: "flex flex-wrap gap-2", children: selectedIds.map((id) => {
                    const o = byId.get(id);
                    return (_jsxs("span", { className: "inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-1 text-body text-primary", children: [_jsx("span", { className: "max-w-[200px] truncate", children: o?.label ?? id }), _jsx("button", { type: "button", className: "rounded p-0.5 text-muted hover:bg-border hover:text-primary", "aria-label": `Remove ${o?.label ?? id}`, onClick: () => remove(id), children: _jsx(X, { className: "h-3.5 w-3.5", strokeWidth: 2 }) })] }, id));
                }) })) : null] }));
}
