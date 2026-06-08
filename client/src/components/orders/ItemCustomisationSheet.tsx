import { useEffect, useMemo, useState } from "react";
import { BottomSheet } from "../ui/BottomSheet";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { cn } from "../../lib/cn";
import { menuItemImageSrc } from "../../lib/menuImageSrc";
import type { MenuItemDetailPos } from "../../types/menu-pos";
import type { CartLine } from "../../stores/cart";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  detail: MenuItemDetailPos;
  onAddToCart: (line: Omit<CartLine, "localId">) => void;
};

function unitPriceFor(
  d: MenuItemDetailPos,
  variantId: string | null,
  selectedAddonIds: Set<string>,
): number {
  let base = d.basePrice;
  if (variantId) {
    const v = d.variants.find((x) => x.id === variantId);
    if (v) base = v.price;
  }
  let add = 0;
  for (const g of d.addonGroups) {
    for (const o of g.items) {
      if (selectedAddonIds.has(o.id)) add += o.price;
    }
  }
  return base + add;
}

export function ItemCustomisationSheet({ isOpen, onClose, detail, onAddToCart }: Props) {
  const [variantId, setVariantId] = useState<string | null>(() =>
    detail.variants.length === 1 ? detail.variants[0]!.id : null,
  );
  const [selectedAddons, setSelectedAddons] = useState<Set<string>>(() => new Set());
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (!isOpen) return;
    setVariantId(detail.variants.length === 1 ? detail.variants[0]!.id : null);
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

  const fixToggleAddon = (group: MenuItemDetailPos["addonGroups"][0], optionId: string) => {
    setSelectedAddons((prev) => {
      const next = new Set(prev);
      const single = group.selectionType === "single" || group.maxSelect <= 1;
      if (single) {
        for (const o of group.items) next.delete(o.id);
        if (!prev.has(optionId)) next.add(optionId);
        return next;
      }
      if (next.has(optionId)) {
        next.delete(optionId);
        return next;
      }
      const countInGroup = group.items.filter((o) => next.has(o.id)).length;
      if (countInGroup >= group.maxSelect) return prev;
      next.add(optionId);
      return next;
    });
  };

  const handleAdd = () => {
    if (validationError || qty < 1) return;
    const addonIds = [...selectedAddons];
    const parts: string[] = [];
    for (const g of detail.addonGroups) {
      for (const o of g.items) {
        if (selectedAddons.has(o.id)) parts.push(o.name);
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
    setVariantId(detail.variants.length === 1 ? detail.variants[0]!.id : null);
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={detail.name}>
      <div className="space-y-5">
        {menuItemImageSrc(detail.imageUrl) ? (
          <div className="overflow-hidden rounded-xl border border-border">
            <img
              src={menuItemImageSrc(detail.imageUrl)}
              alt=""
              className="max-h-48 w-full object-cover"
            />
          </div>
        ) : null}
        <p className="text-body text-muted">
          Base from{" "}
          <span className="font-semibold text-primary">
            {detail.basePrice.toFixed(2)}
          </span>
        </p>

        {detail.variants.length > 0 ? (
          <div>
            <p className="mb-2 text-label font-semibold uppercase tracking-wide text-muted">Variant</p>
            <div className="flex flex-wrap gap-2">
              {detail.variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVariantId(v.id)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-left text-body transition-colors",
                    variantId === v.id
                      ? "border-accent bg-accent/10 font-medium text-primary"
                      : "border-border text-primary hover:bg-surface",
                  )}
                >
                  <span className="block">{v.name}</span>
                  <span className="text-label text-muted">{v.price.toFixed(2)}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {detail.addonGroups.map((g) => (
          <div key={g.id}>
            <p className="mb-1 text-label font-semibold uppercase tracking-wide text-muted">
              {g.name}
              {g.isRequired ? <span className="text-danger"> *</span> : null}
            </p>
            <p className="mb-2 text-[11px] text-muted">
              Choose {g.minSelect === g.maxSelect ? `${g.minSelect}` : `${g.minSelect}–${g.maxSelect}`}
            </p>
            <div className="flex flex-wrap gap-2">
              {g.items.map((o) => {
                const on = selectedAddons.has(o.id);
                const single = g.selectionType === "single" || g.maxSelect <= 1;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => fixToggleAddon(g, o.id)}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-left text-body transition-colors",
                      on
                        ? "border-accent bg-accent/10 font-medium text-primary"
                        : "border-border text-primary hover:bg-surface",
                    )}
                  >
                    <span className="block">{o.name}</span>
                    <span className="text-label text-muted">
                      +{o.price.toFixed(2)}
                    </span>
                    {!single ? (
                      <span className="ml-1 text-[10px] text-muted">(multi)</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <Input
          label="Notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional"
        />

        <div className="flex items-center gap-3">
          <span className="text-label text-muted">Qty</span>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setQty((q) => Math.max(1, q - 1))}>
              −
            </Button>
            <span className="min-w-[2rem] text-center text-body font-medium">{qty}</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => setQty((q) => q + 1)}>
              +
            </Button>
          </div>
        </div>

        {validationError ? <p className="text-body text-danger">{validationError}</p> : null}
        {offMenu ? <p className="text-body text-danger">This item is off the menu.</p> : null}

        <Button
          type="button"
          className="w-full"
          disabled={Boolean(validationError) || offMenu}
          onClick={handleAdd}
        >
          Add to cart · {lineTotal.toFixed(2)}
        </Button>
      </div>
    </BottomSheet>
  );
}
