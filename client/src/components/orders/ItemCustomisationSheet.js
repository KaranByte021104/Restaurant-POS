import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from "react";
import { BottomSheet } from "../ui/BottomSheet";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { cn } from "../../lib/cn";
import { menuItemImageSrc } from "../../lib/menuImageSrc";
function unitPriceFor(d, variantId, selectedAddonIds) {
    let base = d.basePrice;
    if (variantId) {
        const v = d.variants.find((x) => x.id === variantId);
        if (v)
            base = v.price;
    }
    let add = 0;
    for (const g of d.addonGroups) {
        for (const o of g.items) {
            if (selectedAddonIds.has(o.id))
                add += o.price;
        }
    }
    return base + add;
}
export function ItemCustomisationSheet({ isOpen, onClose, detail, onAddToCart }) {
    const [variantId, setVariantId] = useState(() => detail.variants.length === 1 ? detail.variants[0].id : null);
    const [selectedAddons, setSelectedAddons] = useState(() => new Set());
    const [notes, setNotes] = useState("");
    const [qty, setQty] = useState(1);
    useEffect(() => {
        if (!isOpen)
            return;
        setVariantId(detail.variants.length === 1 ? detail.variants[0].id : null);
        setSelectedAddons(new Set());
        setNotes("");
        setQty(1);
    }, [isOpen, detail.id, detail.variants]);
    const validationError = useMemo(() => {
        for (const g of detail.addonGroups) {
            const picked = g.items.filter((o) => selectedAddons.has(o.id));
            if (picked.length < g.minSelect) {
                return `Select at least ${g.minSelect} in “${g.name}”.`;
            }
            if (picked.length > g.maxSelect) {
                return `At most ${g.maxSelect} in “${g.name}”.`;
            }
            if (g.isRequired && picked.length < Math.max(1, g.minSelect)) {
                return `“${g.name}” is required.`;
            }
        }
        if (detail.variants.length > 0 && !variantId) {
            return "Choose a variant.";
        }
        return null;
    }, [detail, selectedAddons, variantId]);
    const unit = unitPriceFor(detail, variantId, selectedAddons);
    const lineTotal = unit * qty;
    const offMenu = detail.isAvailable === false;
    const fixToggleAddon = (group, optionId) => {
        setSelectedAddons((prev) => {
            const next = new Set(prev);
            const single = group.selectionType === "single" || group.maxSelect <= 1;
            if (single) {
                for (const o of group.items)
                    next.delete(o.id);
                if (!prev.has(optionId))
                    next.add(optionId);
                return next;
            }
            if (next.has(optionId)) {
                next.delete(optionId);
                return next;
            }
            const countInGroup = group.items.filter((o) => next.has(o.id)).length;
            if (countInGroup >= group.maxSelect)
                return prev;
            next.add(optionId);
            return next;
        });
    };
    const handleAdd = () => {
        if (validationError || qty < 1)
            return;
        const addonIds = [...selectedAddons];
        const parts = [];
        for (const g of detail.addonGroups) {
            for (const o of g.items) {
                if (selectedAddons.has(o.id))
                    parts.push(o.name);
            }
        }
        onAddToCart({
            menuItemId: detail.id,
            name: detail.name,
            variantId,
            variantName: variantId ? detail.variants.find((v) => v.id === variantId)?.name ?? null : null,
            addonSummary: parts.join(", "),
            unitPriceSnapshot: unit,
            addons: addonIds,
            quantity: qty,
            notes: notes.trim() || null,
            course: null,
        });
        onClose();
        setNotes("");
        setQty(1);
        setSelectedAddons(new Set());
        setVariantId(detail.variants.length === 1 ? detail.variants[0].id : null);
    };
    return (_jsx(BottomSheet, { isOpen: isOpen, onClose: onClose, title: detail.name, children: _jsxs("div", { className: "space-y-5", children: [menuItemImageSrc(detail.imageUrl) ? (_jsx("div", { className: "overflow-hidden rounded-xl border border-border", children: _jsx("img", { src: menuItemImageSrc(detail.imageUrl), alt: "", className: "max-h-48 w-full object-cover" }) })) : null, _jsxs("p", { className: "text-body text-muted", children: ["Base from", " ", _jsx("span", { className: "font-semibold text-primary", children: detail.basePrice.toFixed(2) })] }), detail.variants.length > 0 ? (_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label font-semibold uppercase tracking-wide text-muted", children: "Variant" }), _jsx("div", { className: "flex flex-wrap gap-2", children: detail.variants.map((v) => (_jsxs("button", { type: "button", onClick: () => setVariantId(v.id), className: cn("rounded-xl border px-3 py-2 text-left text-body transition-colors", variantId === v.id
                                    ? "border-accent bg-accent/10 font-medium text-primary"
                                    : "border-border text-primary hover:bg-surface"), children: [_jsx("span", { className: "block", children: v.name }), _jsx("span", { className: "text-label text-muted", children: v.price.toFixed(2) })] }, v.id))) })] })) : null, detail.addonGroups.map((g) => (_jsxs("div", { children: [_jsxs("p", { className: "mb-1 text-label font-semibold uppercase tracking-wide text-muted", children: [g.name, g.isRequired ? _jsx("span", { className: "text-danger", children: " *" }) : null] }), _jsxs("p", { className: "mb-2 text-[11px] text-muted", children: ["Choose ", g.minSelect === g.maxSelect ? `${g.minSelect}` : `${g.minSelect}–${g.maxSelect}`] }), _jsx("div", { className: "flex flex-wrap gap-2", children: g.items.map((o) => {
                                const on = selectedAddons.has(o.id);
                                const single = g.selectionType === "single" || g.maxSelect <= 1;
                                return (_jsxs("button", { type: "button", onClick: () => fixToggleAddon(g, o.id), className: cn("rounded-xl border px-3 py-2 text-left text-body transition-colors", on
                                        ? "border-accent bg-accent/10 font-medium text-primary"
                                        : "border-border text-primary hover:bg-surface"), children: [_jsx("span", { className: "block", children: o.name }), _jsxs("span", { className: "text-label text-muted", children: ["+", o.price.toFixed(2)] }), !single ? (_jsx("span", { className: "ml-1 text-[10px] text-muted", children: "(multi)" })) : null] }, o.id));
                            }) })] }, g.id))), _jsx(Input, { label: "Notes", value: notes, onChange: (e) => setNotes(e.target.value), placeholder: "Optional" }), _jsxs("div", { className: "flex items-center gap-3", children: [_jsx("span", { className: "text-label text-muted", children: "Qty" }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setQty((q) => Math.max(1, q - 1)), children: "\u2212" }), _jsx("span", { className: "min-w-[2rem] text-center text-body font-medium", children: qty }), _jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setQty((q) => q + 1), children: "+" })] })] }), validationError ? _jsx("p", { className: "text-body text-danger", children: validationError }) : null, offMenu ? _jsx("p", { className: "text-body text-danger", children: "This item is off the menu." }) : null, _jsxs(Button, { type: "button", className: "w-full", disabled: Boolean(validationError) || offMenu, onClick: handleAdd, children: ["Add to cart \u00B7 ", lineTotal.toFixed(2)] })] }) }));
}
