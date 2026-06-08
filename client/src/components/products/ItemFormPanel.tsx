import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { menuItemImageSrc } from "../../lib/menuImageSrc";
import { queryKeys } from "../../lib/queryKeys";
import type { CategoryTreeNode } from "../../lib/menuTree";
import { Button } from "../ui/Button";
import { Divider } from "../ui/Divider";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { SlideOver } from "../ui/SlideOver";
import { Spinner } from "../ui/Spinner";

type FoodType = "veg" | "nonveg" | "egg";

type VariantRow = {
  clientKey: string;
  id?: string;
  name: string;
  priceMode: "absolute" | "modifier";
  amount: string;
};

type WeekDay = { enabled: boolean; start: string; end: string };

type MenuItemDetail = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  basePrice: number;
  taxGroupId: string | null;
  sortOrder: number;
  isVeg: boolean;
  isAvailable: boolean;
  taxGroup: { name: string; rate: number } | null;
  variants: Array<{ id: string; name: string; price: number; sortOrder: number }>;
  schedules: Array<{ id: string; dayOfWeek: number; startTime: string; endTime: string; isActive: boolean }>;
  addonGroups: Array<{
    id: string;
    name: string;
    items: Array<{ id: string; name: string; price: number }>;
  }>;
};

type AddonGroupListRow = {
  id: string;
  name: string;
  selectionType: string;
  isRequired: boolean;
  items: Array<{ id: string; name: string; price: number }>;
};

type TaxGroupRow = { id: string; name: string; rate: number };

const GST_SLABS = [0, 5, 12, 18, 28] as const;

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function newKey() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function emptyWeek(): Record<number, WeekDay> {
  const w: Record<number, WeekDay> = {};
  for (let d = 0; d <= 6; d++) {
    w[d] = { enabled: false, start: "09:00", end: "22:00" };
  }
  return w;
}

function foodTypeFromDetail(isVeg: boolean): FoodType {
  return isVeg ? "veg" : "nonveg";
}

function groupSchedulePosts(week: Record<number, WeekDay>): Array<{ days: number[]; start: string; end: string }> {
  const map = new Map<string, number[]>();
  for (let d = 0; d <= 6; d++) {
    const st = week[d];
    if (!st?.enabled) continue;
    const key = `${st.start}|${st.end}`;
    const arr = map.get(key) ?? [];
    arr.push(d);
    map.set(key, arr);
  }
  return [...map.entries()].map(([key, days]) => {
    const [start, end] = key.split("|");
    return { days, start: start!, end: end! };
  });
}

async function syncSchedules(itemId: string, existingIds: string[], week: Record<number, WeekDay>) {
  await Promise.all(existingIds.map((sid) => api.delete(`/menu/items/${itemId}/schedules/${sid}`)));
  const groups = groupSchedulePosts(week);
  for (const g of groups) {
    if (g.days.length) {
      await api.post(`/menu/items/${itemId}/schedules`, {
        daysOfWeek: g.days,
        startTime: g.start,
        endTime: g.end,
        isActive: true,
      });
    }
  }
}

function flattenCategoriesForSelect(nodes: CategoryTreeNode[], depth = 0): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  for (const n of nodes) {
    out.push({ id: n.id, label: `${"— ".repeat(depth)}${n.name}`.trim() });
    out.push(...flattenCategoriesForSelect(n.children, depth + 1));
  }
  return out;
}

export type ItemFormPanelProps = {
  isOpen: boolean;
  onClose: () => void;
  itemId: string | null;
  categories: CategoryTreeNode[];
  outletId: string;
  merchantId: string;
};

export function ItemFormPanel({ isOpen, onClose, itemId, categories, outletId, merchantId }: ItemFormPanelProps) {
  const queryClient = useQueryClient();
  const flatCats = useMemo(() => flattenCategoriesForSelect(categories), [categories]);

  const addonGroupsQuery = useQuery({
    queryKey: queryKeys.menu.addonGroups(outletId),
    queryFn: async () => {
      const res = await api.get<AddonGroupListRow[]>("/menu/addon-groups");
      return res.data;
    },
    enabled: isOpen && Boolean(outletId),
  });

  const taxGroupsQuery = useQuery({
    queryKey: queryKeys.menu.taxGroups(merchantId),
    queryFn: async () => {
      const res = await api.get<TaxGroupRow[]>("/menu/tax-groups");
      return res.data;
    },
    enabled: isOpen && Boolean(merchantId),
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.menu.itemDetail(itemId ?? ""),
    queryFn: async () => {
      const res = await api.get<MenuItemDetail>(`/menu/items/${itemId}`);
      return res.data;
    },
    enabled: isOpen && Boolean(itemId),
  });

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [foodType, setFoodType] = useState<FoodType>("veg");
  const [sortOrder, setSortOrder] = useState("0");
  const [isAvailable, setIsAvailable] = useState(true);
  const [basePrice, setBasePrice] = useState("");
  const [taxGroupId, setTaxGroupId] = useState("");
  const [addonGroupIds, setAddonGroupIds] = useState<string[]>([]);
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFileName, setImageFileName] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [week, setWeek] = useState<Record<number, WeekDay>>(() => emptyWeek());
  const [formError, setFormError] = useState<string | null>(null);
  const [dragVariantKey, setDragVariantKey] = useState<string | null>(null);
  /** Avoid resetting the form when React Query refetches item detail (would clear a chosen file before save). */
  const detailHydratedRef = useRef<string | null>(null);
  const imageFileRef = useRef<File | null>(null);
  const removeImageRef = useRef(false);

  useEffect(() => {
    imageFileRef.current = imageFile;
  }, [imageFile]);
  useEffect(() => {
    removeImageRef.current = removeImage;
  }, [removeImage]);

  const resetFromDetail = useCallback((d: MenuItemDetail | undefined) => {
    if (!d) {
      setName("");
      setCategoryId(flatCats[0]?.id ?? "");
      setDescription("");
      setFoodType("veg");
      setSortOrder("0");
      setIsAvailable(true);
      setBasePrice("");
      setTaxGroupId("");
      setAddonGroupIds([]);
      setVariants([]);
      setImagePreview(null);
      setImageFileName(null);
      setImageFile(null);
      setRemoveImage(false);
      setScheduleEnabled(false);
      setWeek(emptyWeek());
      return;
    }
    setName(d.name);
    setCategoryId(d.categoryId);
    setDescription(d.description ?? "");
    setFoodType(foodTypeFromDetail(d.isVeg));
    setSortOrder(String(d.sortOrder));
    setIsAvailable(d.isAvailable);
    setBasePrice(String(d.basePrice));
    setTaxGroupId(d.taxGroupId ?? "");
    setAddonGroupIds(d.addonGroups.map((g) => g.id));
    setVariants(
      d.variants.map((v) => ({
        clientKey: v.id,
        id: v.id,
        name: v.name,
        priceMode: "absolute" as const,
        amount: String(v.price),
      })),
    );
    setImagePreview(d.imageUrl ? menuItemImageSrc(d.imageUrl) ?? d.imageUrl : null);
    setImageFileName(null);
    setImageFile(null);
    setRemoveImage(false);
    const w = emptyWeek();
    let any = false;
    for (const s of d.schedules) {
      if (!s.isActive) continue;
      any = true;
      const cur = w[s.dayOfWeek];
      if (cur && !cur.enabled) {
        w[s.dayOfWeek] = { enabled: true, start: s.startTime, end: s.endTime };
      }
    }
    setScheduleEnabled(any);
    setWeek(w);
  }, [flatCats]);

  useEffect(() => {
    if (!isOpen) {
      detailHydratedRef.current = null;
      return;
    }
    if (!itemId) {
      if (detailHydratedRef.current !== "__new__") {
        resetFromDetail(undefined);
        detailHydratedRef.current = "__new__";
      }
      return;
    }
    if (!detailQuery.data) return;
    if (detailHydratedRef.current === itemId) return;
    resetFromDetail(detailQuery.data);
    detailHydratedRef.current = itemId;
  }, [isOpen, itemId, detailQuery.data, resetFromDetail]);

  const selectedTaxRate = taxGroupsQuery.data?.find((t) => t.id === taxGroupId)?.rate ?? 0;
  const baseNum = Number(basePrice);
  const baseValid = !Number.isNaN(baseNum) && baseNum >= 0;

  const saveMutation = useMutation({
    mutationFn: async () => {
      setFormError(null);
      const bp = Number(basePrice);
      if (!name.trim() || !categoryId) throw new Error("Name and category are required.");
      if (Number.isNaN(bp) || bp < 0) throw new Error("Base price must be a valid number.");

      const variantRows = variants.map((v, i) => {
        const amt = Number(v.amount);
        if (!v.name.trim() || Number.isNaN(amt) || amt < 0) {
          throw new Error("Each variant needs a name and valid price / modifier.");
        }
        const price = v.priceMode === "modifier" ? bp + amt : amt;
        return {
          id: v.id,
          name: v.name.trim(),
          price,
          sortOrder: i,
        };
      });

      const isVeg = foodType === "veg";

      let imageUrlPatch: string | undefined;
      const removing = removeImageRef.current;
      const file = imageFileRef.current;
      if (removing) {
        imageUrlPatch = "";
      } else if (file && itemId) {
        const fd = new FormData();
        fd.append("file", file, file.name);
        const up = await api.post<{ imageUrl: string }>(`/menu/items/${itemId}/image`, fd);
        const uploaded = typeof up.data?.imageUrl === "string" ? up.data.imageUrl.trim() : "";
        if (!uploaded) {
          throw new Error("Image upload did not return a URL. Try again or use JPEG/PNG/WebP/GIF.");
        }
        imageUrlPatch = uploaded;
      }

      const common = {
        categoryId,
        name: name.trim(),
        description: description.trim() || null,
        basePrice: bp,
        taxGroupId: taxGroupId || null,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        isVeg,
        isAvailable,
        addonGroupIds,
      };

      if (itemId) {
        await api.patch(`/menu/items/${itemId}`, {
          ...common,
          ...(imageUrlPatch !== undefined ? { imageUrl: imageUrlPatch } : {}),
          variants: variantRows.map((v) => (v.id ? { id: v.id, name: v.name, price: v.price, sortOrder: v.sortOrder } : { name: v.name, price: v.price, sortOrder: v.sortOrder })),
        });
        const existingScheduleIds = detailQuery.data?.schedules.filter((s) => s.isActive).map((s) => s.id) ?? [];
        if (scheduleEnabled) {
          await syncSchedules(itemId, existingScheduleIds, week);
        } else if (existingScheduleIds.length) {
          await syncSchedules(itemId, existingScheduleIds, emptyWeek());
        }
        return { id: itemId };
      }

      const res = await api.post<{ id: string }>("/menu/items", {
        ...common,
        ...(imageUrlPatch !== undefined ? { imageUrl: imageUrlPatch } : {}),
        variants: variantRows.map(({ name, price, sortOrder }) => ({ name, price, sortOrder })),
      });
      const newId = res.data.id;
      if (file && !itemId) {
        const fd = new FormData();
        fd.append("file", file, file.name);
        await api.post(`/menu/items/${newId}/image`, fd);
      }
      if (scheduleEnabled) {
        const posts = groupSchedulePosts(week);
        for (const g of posts) {
          if (g.days.length) {
            await api.post(`/menu/items/${newId}/schedules`, {
              daysOfWeek: g.days,
              startTime: g.start,
              endTime: g.end,
              isActive: true,
            });
          }
        }
      }
      return { id: newId };
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["menu"] });
      if (data?.id) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.menu.itemDetail(data.id) });
      }
      onClose();
    },
    onError: (e) => setFormError(getApiErrorMessage(e)),
  });

  const addonById = useMemo(() => {
    const m = new Map<string, AddonGroupListRow>();
    for (const g of addonGroupsQuery.data ?? []) m.set(g.id, g);
    return m;
  }, [addonGroupsQuery.data]);

  const toggleAddon = (id: string) => {
    setAddonGroupIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const onImagePick = (file: File | null) => {
    if (!file) return;
    setImageFile(file);
    setRemoveImage(false);
    setImageFileName(file.name);
    const url = URL.createObjectURL(file);
    setImagePreview(url);
  };

  useEffect(() => {
    return () => {
      if (imagePreview?.startsWith("blob:")) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const reorderVariants = (from: number, to: number) => {
    setVariants((rows) => {
      const next = [...rows];
      const [m] = next.splice(from, 1);
      if (!m) return rows;
      next.splice(to, 0, m);
      return next;
    });
  };

  const title = itemId ? "Edit product" : "Add product";
  const loadingDetail = Boolean(itemId) && detailQuery.isLoading;

  return (
    <SlideOver isOpen={isOpen} onClose={onClose} title={title}>
      {loadingDetail ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : (
        <form
          className="flex max-w-3xl flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
        >
          {formError ? <p className="text-body text-danger">{formError}</p> : null}

          <section>
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Basic details</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Input label="Item name" value={name} onChange={(e) => setName(e.target.value)} required />
              <Select label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {flatCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
              <div className="sm:col-span-2">
                <label className="text-label uppercase tracking-wide text-muted" htmlFor="desc">
                  Description
                </label>
                <textarea
                  id="desc"
                  className="mt-1 min-h-[4.5rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="sm:col-span-2">
                <span className="text-label uppercase tracking-wide text-muted">Food type</span>
                <div className="mt-2 inline-flex rounded-lg border border-border p-0.5">
                  {(
                    [
                      ["veg", "Veg"],
                      ["nonveg", "Non-veg"],
                      ["egg", "Egg"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFoodType(key)}
                      className={`rounded-md px-3 py-1.5 text-body font-medium transition-colors ${
                        foodType === key ? "bg-accent text-white shadow-sm" : "text-muted hover:text-primary"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <Input label="Sort order" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface/40 px-3 py-2 sm:col-span-2">
                <span className="text-body text-primary">Available</span>
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-border accent-accent"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                />
              </label>
            </div>
          </section>

          <Divider />

          <section>
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Pricing</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Input label="Base price" type="number" min={0} step="0.01" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} />
              <Select
                label="Tax group"
                value={taxGroupId}
                onChange={(e) => setTaxGroupId(e.target.value)}
                disabled={taxGroupsQuery.isLoading}
              >
                <option value="">{taxGroupsQuery.isLoading ? "Loading…" : "None (0%)"}</option>
                {(taxGroupsQuery.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.rate}%)
                  </option>
                ))}
              </Select>
              {taxGroupsQuery.isError ? (
                <p className="text-label text-danger">Could not load tax groups. Refresh and try again.</p>
              ) : null}
            </div>
            <p className="mt-2 text-label text-muted">GST preview (exclusive tax)</p>
            <ul className="mt-1 space-y-1 rounded-lg border border-border bg-surface/40 p-3 text-body text-primary">
              {GST_SLABS.map((slab) => {
                const total = baseValid ? baseNum * (1 + slab / 100) : null;
                const active = slab === selectedTaxRate;
                return (
                  <li key={slab} className={active ? "font-semibold text-accent" : ""}>
                    {slab}% → {total !== null ? `₹${total.toFixed(2)}` : "—"}
                    {active ? " (selected group)" : ""}
                  </li>
                );
              })}
            </ul>
          </section>

          <Divider />

          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Variants</h3>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setVariants((v) => [...v, { clientKey: newKey(), name: "", priceMode: "modifier", amount: "0" }])
                }
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                Add variant
              </Button>
            </div>
            <div className="mt-3 space-y-3">
              {variants.length === 0 ? (
                <p className="text-body text-muted">No variants — the item uses base price only.</p>
              ) : (
                variants.map((row, idx) => (
                  <div
                    key={row.clientKey}
                    draggable
                    onDragStart={() => setDragVariantKey(row.clientKey)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (!dragVariantKey || dragVariantKey === row.clientKey) return;
                      const from = variants.findIndex((r) => r.clientKey === dragVariantKey);
                      if (from < 0) return;
                      reorderVariants(from, idx);
                      setDragVariantKey(null);
                    }}
                    className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface/30 p-3"
                  >
                    <GripVertical className="mb-2 h-5 w-5 shrink-0 cursor-grab text-muted" aria-hidden />
                    <Input label="Name" value={row.name} onChange={(e) => setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, name: e.target.value } : r)))} className="min-w-[8rem] flex-1" />
                    <div className="flex flex-col gap-1">
                      <span className="text-label uppercase tracking-wide text-muted">Mode</span>
                      <div className="inline-flex rounded-lg border border-border p-0.5">
                        <button
                          type="button"
                          className={`rounded-md px-2 py-1 text-label ${row.priceMode === "modifier" ? "bg-accent text-white" : "text-muted"}`}
                          onClick={() =>
                            setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, priceMode: "modifier" } : r)))
                          }
                        >
                          + Base
                        </button>
                        <button
                          type="button"
                          className={`rounded-md px-2 py-1 text-label ${row.priceMode === "absolute" ? "bg-accent text-white" : "text-muted"}`}
                          onClick={() =>
                            setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, priceMode: "absolute" } : r)))
                          }
                        >
                          Fixed
                        </button>
                      </div>
                    </div>
                    <Input
                      label={row.priceMode === "modifier" ? "Modifier" : "Price"}
                      type="number"
                      min={0}
                      step="0.01"
                      value={row.amount}
                      onChange={(e) =>
                        setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, amount: e.target.value } : r)))
                      }
                      className="w-28"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mb-0.5"
                      aria-label="Remove variant"
                      onClick={() => setVariants((rs) => rs.filter((r) => r.clientKey !== row.clientKey))}
                    >
                      <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.75} />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </section>

          <Divider />

          <section>
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Addons</h3>
            <p className="mt-1 text-body text-muted">Toggle groups to link to this item.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(addonGroupsQuery.data ?? []).map((g) => {
                const on = addonGroupIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleAddon(g.id)}
                    className={`rounded-full border px-3 py-1.5 text-body transition-colors ${
                      on ? "border-accent bg-accent/15 text-accent ring-1 ring-inset ring-accent/30" : "border-border bg-card text-primary"
                    }`}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
            {addonGroupIds.length ? (
              <div className="mt-4 rounded-lg border border-border bg-surface/40 p-3">
                <p className="text-label uppercase tracking-wide text-muted">Preview</p>
                <ul className="mt-2 space-y-2 text-body text-primary">
                  {addonGroupIds.map((id) => {
                    const g = addonById.get(id);
                    if (!g) return null;
                    return (
                      <li key={id}>
                        <span className="font-medium">{g.name}</span>
                        <ul className="ml-3 mt-1 list-disc text-muted">
                          {g.items.map((it) => (
                            <li key={it.id}>
                              {it.name} — ₹{it.price.toFixed(2)}
                            </li>
                          ))}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </section>

          <Divider />

          <section>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface/40 px-3 py-2">
              <span className="text-body text-primary">Availability schedule</span>
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent"
                checked={scheduleEnabled}
                onChange={(e) => setScheduleEnabled(e.target.checked)}
              />
            </label>
            {scheduleEnabled ? (
              <div className="mt-4 space-y-3">
                {([0, 1, 2, 3, 4, 5, 6] as const).map((d) => (
                  <div key={d} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
                    <label className="flex w-24 items-center gap-2 text-body">
                      <input
                        type="checkbox"
                        checked={week[d]!.enabled}
                        onChange={(e) =>
                          setWeek((w) => ({
                            ...w,
                            [d]: { ...w[d]!, enabled: e.target.checked },
                          }))
                        }
                      />
                      {DAY_LABELS[d]}
                    </label>
                    {week[d]!.enabled ? (
                      <>
                        <Input
                          type="time"
                          value={week[d]!.start}
                          onChange={(e) => setWeek((w) => ({ ...w, [d]: { ...w[d]!, start: e.target.value } }))}
                          className="w-36"
                        />
                        <span className="text-muted">to</span>
                        <Input
                          type="time"
                          value={week[d]!.end}
                          onChange={(e) => setWeek((w) => ({ ...w, [d]: { ...w[d]!, end: e.target.value } }))}
                          className="w-36"
                        />
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          <Divider />

          <section>
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Image</h3>
            <p className="mt-1 text-body text-muted">
              JPEG / JFIF, PNG, WebP, or GIF — up to 5 MB. Shown on the menu and order screen.
            </p>
            <div className="mt-3 flex flex-wrap items-start gap-4">
              <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface text-label text-muted">
                {imagePreview ? <img src={imagePreview} alt="" className="h-full w-full object-cover" /> : "No image"}
              </div>
              <div className="flex flex-col gap-2">
                <input
                  type="file"
                  accept="image/*"
                  className="text-body text-primary file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-white"
                  onChange={(e) => onImagePick(e.target.files?.[0] ?? null)}
                />
                {imageFileName ? <p className="text-label text-muted">{imageFileName}</p> : null}
                {imagePreview || itemId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setImageFile(null);
                      setImageFileName(null);
                      setRemoveImage(true);
                      setImagePreview(null);
                    }}
                  >
                    Remove image
                  </Button>
                ) : null}
              </div>
            </div>
          </section>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              Save
            </Button>
          </div>
        </form>
      )}
    </SlideOver>
  );
}
