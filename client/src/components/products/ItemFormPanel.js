import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { menuItemImageSrc } from "../../lib/menuImageSrc";
import { queryKeys } from "../../lib/queryKeys";
import { Button } from "../ui/Button";
import { Divider } from "../ui/Divider";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { SlideOver } from "../ui/SlideOver";
import { Spinner } from "../ui/Spinner";
const GST_SLABS = [0, 5, 12, 18, 28];
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function newKey() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
function emptyWeek() {
    const w = {};
    for (let d = 0; d <= 6; d++) {
        w[d] = { enabled: false, start: "09:00", end: "22:00" };
    }
    return w;
}
function foodTypeFromDetail(isVeg) {
    return isVeg ? "veg" : "nonveg";
}
function groupSchedulePosts(week) {
    const map = new Map();
    for (let d = 0; d <= 6; d++) {
        const st = week[d];
        if (!st?.enabled)
            continue;
        const key = `${st.start}|${st.end}`;
        const arr = map.get(key) ?? [];
        arr.push(d);
        map.set(key, arr);
    }
    return [...map.entries()].map(([key, days]) => {
        const [start, end] = key.split("|");
        return { days, start: start, end: end };
    });
}
async function syncSchedules(itemId, existingIds, week) {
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
function flattenCategoriesForSelect(nodes, depth = 0) {
    const out = [];
    for (const n of nodes) {
        out.push({ id: n.id, label: `${"— ".repeat(depth)}${n.name}`.trim() });
        out.push(...flattenCategoriesForSelect(n.children, depth + 1));
    }
    return out;
}
export function ItemFormPanel({ isOpen, onClose, itemId, categories, outletId, merchantId }) {
    const queryClient = useQueryClient();
    const flatCats = useMemo(() => flattenCategoriesForSelect(categories), [categories]);
    const addonGroupsQuery = useQuery({
        queryKey: queryKeys.menu.addonGroups(outletId),
        queryFn: async () => {
            const res = await api.get("/menu/addon-groups");
            return res.data;
        },
        enabled: isOpen && Boolean(outletId),
    });
    const taxGroupsQuery = useQuery({
        queryKey: queryKeys.menu.taxGroups(merchantId),
        queryFn: async () => {
            const res = await api.get("/menu/tax-groups");
            return res.data;
        },
        enabled: isOpen && Boolean(merchantId),
    });
    const detailQuery = useQuery({
        queryKey: queryKeys.menu.itemDetail(itemId ?? ""),
        queryFn: async () => {
            const res = await api.get(`/menu/items/${itemId}`);
            return res.data;
        },
        enabled: isOpen && Boolean(itemId),
    });
    const [name, setName] = useState("");
    const [categoryId, setCategoryId] = useState("");
    const [description, setDescription] = useState("");
    const [foodType, setFoodType] = useState("veg");
    const [sortOrder, setSortOrder] = useState("0");
    const [isAvailable, setIsAvailable] = useState(true);
    const [basePrice, setBasePrice] = useState("");
    const [taxGroupId, setTaxGroupId] = useState("");
    const [addonGroupIds, setAddonGroupIds] = useState([]);
    const [variants, setVariants] = useState([]);
    const [imagePreview, setImagePreview] = useState(null);
    const [imageFileName, setImageFileName] = useState(null);
    const [imageFile, setImageFile] = useState(null);
    const [removeImage, setRemoveImage] = useState(false);
    const [scheduleEnabled, setScheduleEnabled] = useState(false);
    const [week, setWeek] = useState(() => emptyWeek());
    const [formError, setFormError] = useState(null);
    const [dragVariantKey, setDragVariantKey] = useState(null);
    /** Avoid resetting the form when React Query refetches item detail (would clear a chosen file before save). */
    const detailHydratedRef = useRef(null);
    const imageFileRef = useRef(null);
    const removeImageRef = useRef(false);
    useEffect(() => {
        imageFileRef.current = imageFile;
    }, [imageFile]);
    useEffect(() => {
        removeImageRef.current = removeImage;
    }, [removeImage]);
    const resetFromDetail = useCallback((d) => {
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
        setVariants(d.variants.map((v) => ({
            clientKey: v.id,
            id: v.id,
            name: v.name,
            priceMode: "absolute",
            amount: String(v.price),
        })));
        setImagePreview(d.imageUrl ? menuItemImageSrc(d.imageUrl) ?? d.imageUrl : null);
        setImageFileName(null);
        setImageFile(null);
        setRemoveImage(false);
        const w = emptyWeek();
        let any = false;
        for (const s of d.schedules) {
            if (!s.isActive)
                continue;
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
        if (!detailQuery.data)
            return;
        if (detailHydratedRef.current === itemId)
            return;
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
            if (!name.trim() || !categoryId)
                throw new Error("Name and category are required.");
            if (Number.isNaN(bp) || bp < 0)
                throw new Error("Base price must be a valid number.");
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
            let imageUrlPatch;
            const removing = removeImageRef.current;
            const file = imageFileRef.current;
            if (removing) {
                imageUrlPatch = "";
            }
            else if (file && itemId) {
                const fd = new FormData();
                fd.append("file", file, file.name);
                const up = await api.post(`/menu/items/${itemId}/image`, fd);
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
                }
                else if (existingScheduleIds.length) {
                    await syncSchedules(itemId, existingScheduleIds, emptyWeek());
                }
                return { id: itemId };
            }
            const res = await api.post("/menu/items", {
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
        const m = new Map();
        for (const g of addonGroupsQuery.data ?? [])
            m.set(g.id, g);
        return m;
    }, [addonGroupsQuery.data]);
    const toggleAddon = (id) => {
        setAddonGroupIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    };
    const onImagePick = (file) => {
        if (!file)
            return;
        setImageFile(file);
        setRemoveImage(false);
        setImageFileName(file.name);
        const url = URL.createObjectURL(file);
        setImagePreview(url);
    };
    useEffect(() => {
        return () => {
            if (imagePreview?.startsWith("blob:"))
                URL.revokeObjectURL(imagePreview);
        };
    }, [imagePreview]);
    const reorderVariants = (from, to) => {
        setVariants((rows) => {
            const next = [...rows];
            const [m] = next.splice(from, 1);
            if (!m)
                return rows;
            next.splice(to, 0, m);
            return next;
        });
    };
    const title = itemId ? "Edit product" : "Add product";
    const loadingDetail = Boolean(itemId) && detailQuery.isLoading;
    return (_jsx(SlideOver, { isOpen: isOpen, onClose: onClose, title: title, children: loadingDetail ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : (_jsxs("form", { className: "flex max-w-3xl flex-col gap-6", onSubmit: (e) => {
                e.preventDefault();
                saveMutation.mutate();
            }, children: [formError ? _jsx("p", { className: "text-body text-danger", children: formError }) : null, _jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Basic details" }), _jsxs("div", { className: "mt-3 grid gap-4 sm:grid-cols-2", children: [_jsx(Input, { label: "Item name", value: name, onChange: (e) => setName(e.target.value), required: true }), _jsx(Select, { label: "Category", value: categoryId, onChange: (e) => setCategoryId(e.target.value), children: flatCats.map((c) => (_jsx("option", { value: c.id, children: c.label }, c.id))) }), _jsxs("div", { className: "sm:col-span-2", children: [_jsx("label", { className: "text-label uppercase tracking-wide text-muted", htmlFor: "desc", children: "Description" }), _jsx("textarea", { id: "desc", className: "mt-1 min-h-[4.5rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent", value: description, onChange: (e) => setDescription(e.target.value), placeholder: "Optional" })] }), _jsxs("div", { className: "sm:col-span-2", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Food type" }), _jsx("div", { className: "mt-2 inline-flex rounded-lg border border-border p-0.5", children: [
                                                ["veg", "Veg"],
                                                ["nonveg", "Non-veg"],
                                                ["egg", "Egg"],
                                            ].map(([key, label]) => (_jsx("button", { type: "button", onClick: () => setFoodType(key), className: `rounded-md px-3 py-1.5 text-body font-medium transition-colors ${foodType === key ? "bg-accent text-white shadow-sm" : "text-muted hover:text-primary"}`, children: label }, key))) })] }), _jsx(Input, { label: "Sort order", type: "number", value: sortOrder, onChange: (e) => setSortOrder(e.target.value) }), _jsxs("label", { className: "flex items-center justify-between gap-3 rounded-lg border border-border bg-surface/40 px-3 py-2 sm:col-span-2", children: [_jsx("span", { className: "text-body text-primary", children: "Available" }), _jsx("input", { type: "checkbox", className: "h-4 w-4 rounded border-border accent-accent", checked: isAvailable, onChange: (e) => setIsAvailable(e.target.checked) })] })] })] }), _jsx(Divider, {}), _jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Pricing" }), _jsxs("div", { className: "mt-3 grid gap-4 sm:grid-cols-2", children: [_jsx(Input, { label: "Base price", type: "number", min: 0, step: "0.01", value: basePrice, onChange: (e) => setBasePrice(e.target.value) }), _jsxs(Select, { label: "Tax group", value: taxGroupId, onChange: (e) => setTaxGroupId(e.target.value), disabled: taxGroupsQuery.isLoading, children: [_jsx("option", { value: "", children: taxGroupsQuery.isLoading ? "Loading…" : "None (0%)" }), (taxGroupsQuery.data ?? []).map((t) => (_jsxs("option", { value: t.id, children: [t.name, " (", t.rate, "%)"] }, t.id)))] }), taxGroupsQuery.isError ? (_jsx("p", { className: "text-label text-danger", children: "Could not load tax groups. Refresh and try again." })) : null] }), _jsx("p", { className: "mt-2 text-label text-muted", children: "GST preview (exclusive tax)" }), _jsx("ul", { className: "mt-1 space-y-1 rounded-lg border border-border bg-surface/40 p-3 text-body text-primary", children: GST_SLABS.map((slab) => {
                                const total = baseValid ? baseNum * (1 + slab / 100) : null;
                                const active = slab === selectedTaxRate;
                                return (_jsxs("li", { className: active ? "font-semibold text-accent" : "", children: [slab, "% \u2192 ", total !== null ? `₹${total.toFixed(2)}` : "—", active ? " (selected group)" : ""] }, slab));
                            }) })] }), _jsx(Divider, {}), _jsxs("section", { children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Variants" }), _jsxs(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => setVariants((v) => [...v, { clientKey: newKey(), name: "", priceMode: "modifier", amount: "0" }]), children: [_jsx(Plus, { className: "h-4 w-4", strokeWidth: 1.75 }), "Add variant"] })] }), _jsx("div", { className: "mt-3 space-y-3", children: variants.length === 0 ? (_jsx("p", { className: "text-body text-muted", children: "No variants \u2014 the item uses base price only." })) : (variants.map((row, idx) => (_jsxs("div", { draggable: true, onDragStart: () => setDragVariantKey(row.clientKey), onDragOver: (e) => e.preventDefault(), onDrop: () => {
                                    if (!dragVariantKey || dragVariantKey === row.clientKey)
                                        return;
                                    const from = variants.findIndex((r) => r.clientKey === dragVariantKey);
                                    if (from < 0)
                                        return;
                                    reorderVariants(from, idx);
                                    setDragVariantKey(null);
                                }, className: "flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface/30 p-3", children: [_jsx(GripVertical, { className: "mb-2 h-5 w-5 shrink-0 cursor-grab text-muted", "aria-hidden": true }), _jsx(Input, { label: "Name", value: row.name, onChange: (e) => setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, name: e.target.value } : r))), className: "min-w-[8rem] flex-1" }), _jsxs("div", { className: "flex flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Mode" }), _jsxs("div", { className: "inline-flex rounded-lg border border-border p-0.5", children: [_jsx("button", { type: "button", className: `rounded-md px-2 py-1 text-label ${row.priceMode === "modifier" ? "bg-accent text-white" : "text-muted"}`, onClick: () => setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, priceMode: "modifier" } : r))), children: "+ Base" }), _jsx("button", { type: "button", className: `rounded-md px-2 py-1 text-label ${row.priceMode === "absolute" ? "bg-accent text-white" : "text-muted"}`, onClick: () => setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, priceMode: "absolute" } : r))), children: "Fixed" })] })] }), _jsx(Input, { label: row.priceMode === "modifier" ? "Modifier" : "Price", type: "number", min: 0, step: "0.01", value: row.amount, onChange: (e) => setVariants((rs) => rs.map((r) => (r.clientKey === row.clientKey ? { ...r, amount: e.target.value } : r))), className: "w-28" }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", className: "mb-0.5", "aria-label": "Remove variant", onClick: () => setVariants((rs) => rs.filter((r) => r.clientKey !== row.clientKey)), children: _jsx(Trash2, { className: "h-4 w-4 text-danger", strokeWidth: 1.75 }) })] }, row.clientKey)))) })] }), _jsx(Divider, {}), _jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Addons" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Toggle groups to link to this item." }), _jsx("div", { className: "mt-3 flex flex-wrap gap-2", children: (addonGroupsQuery.data ?? []).map((g) => {
                                const on = addonGroupIds.includes(g.id);
                                return (_jsx("button", { type: "button", onClick: () => toggleAddon(g.id), className: `rounded-full border px-3 py-1.5 text-body transition-colors ${on ? "border-accent bg-accent/15 text-accent ring-1 ring-inset ring-accent/30" : "border-border bg-card text-primary"}`, children: g.name }, g.id));
                            }) }), addonGroupIds.length ? (_jsxs("div", { className: "mt-4 rounded-lg border border-border bg-surface/40 p-3", children: [_jsx("p", { className: "text-label uppercase tracking-wide text-muted", children: "Preview" }), _jsx("ul", { className: "mt-2 space-y-2 text-body text-primary", children: addonGroupIds.map((id) => {
                                        const g = addonById.get(id);
                                        if (!g)
                                            return null;
                                        return (_jsxs("li", { children: [_jsx("span", { className: "font-medium", children: g.name }), _jsx("ul", { className: "ml-3 mt-1 list-disc text-muted", children: g.items.map((it) => (_jsxs("li", { children: [it.name, " \u2014 \u20B9", it.price.toFixed(2)] }, it.id))) })] }, id));
                                    }) })] })) : null] }), _jsx(Divider, {}), _jsxs("section", { children: [_jsxs("label", { className: "flex items-center justify-between gap-3 rounded-lg border border-border bg-surface/40 px-3 py-2", children: [_jsx("span", { className: "text-body text-primary", children: "Availability schedule" }), _jsx("input", { type: "checkbox", className: "h-4 w-4 accent-accent", checked: scheduleEnabled, onChange: (e) => setScheduleEnabled(e.target.checked) })] }), scheduleEnabled ? (_jsx("div", { className: "mt-4 space-y-3", children: [0, 1, 2, 3, 4, 5, 6].map((d) => (_jsxs("div", { className: "flex flex-wrap items-center gap-3 rounded-lg border border-border p-3", children: [_jsxs("label", { className: "flex w-24 items-center gap-2 text-body", children: [_jsx("input", { type: "checkbox", checked: week[d].enabled, onChange: (e) => setWeek((w) => ({
                                                    ...w,
                                                    [d]: { ...w[d], enabled: e.target.checked },
                                                })) }), DAY_LABELS[d]] }), week[d].enabled ? (_jsxs(_Fragment, { children: [_jsx(Input, { type: "time", value: week[d].start, onChange: (e) => setWeek((w) => ({ ...w, [d]: { ...w[d], start: e.target.value } })), className: "w-36" }), _jsx("span", { className: "text-muted", children: "to" }), _jsx(Input, { type: "time", value: week[d].end, onChange: (e) => setWeek((w) => ({ ...w, [d]: { ...w[d], end: e.target.value } })), className: "w-36" })] })) : null] }, d))) })) : null] }), _jsx(Divider, {}), _jsxs("section", { children: [_jsx("h3", { className: "text-label font-semibold uppercase tracking-wide text-muted", children: "Image" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "JPEG / JFIF, PNG, WebP, or GIF \u2014 up to 5 MB. Shown on the menu and order screen." }), _jsxs("div", { className: "mt-3 flex flex-wrap items-start gap-4", children: [_jsx("div", { className: "flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface text-label text-muted", children: imagePreview ? _jsx("img", { src: imagePreview, alt: "", className: "h-full w-full object-cover" }) : "No image" }), _jsxs("div", { className: "flex flex-col gap-2", children: [_jsx("input", { type: "file", accept: "image/*", className: "text-body text-primary file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-white", onChange: (e) => onImagePick(e.target.files?.[0] ?? null) }), imageFileName ? _jsx("p", { className: "text-label text-muted", children: imageFileName }) : null, imagePreview || itemId ? (_jsx(Button, { type: "button", size: "sm", variant: "secondary", onClick: () => {
                                                setImageFile(null);
                                                setImageFileName(null);
                                                setRemoveImage(true);
                                                setImagePreview(null);
                                            }, children: "Remove image" })) : null] })] })] }), _jsxs("div", { className: "flex justify-end gap-2 border-t border-border pt-4", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancel" }), _jsx(Button, { type: "submit", loading: saveMutation.isPending, children: "Save" })] })] })) }));
}
