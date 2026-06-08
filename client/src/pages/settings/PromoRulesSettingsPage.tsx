import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parse } from "date-fns";
import { useMemo, useState } from "react";
import { Button } from "../../components/ui/Button";
import { SlideOver } from "../../components/ui/SlideOver";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Divider } from "../../components/ui/Divider";
import { Toggle } from "../../components/ui/Toggle";
import { Input } from "../../components/ui/Input";
import { DatePicker } from "../../components/ui/DatePicker";
import { DaySelector } from "../../components/ui/DaySelector";
import { TimePicker } from "../../components/ui/TimePicker";
import { MultiSelectSearch } from "../../components/ui/MultiSelectSearch";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import type { CategoryTreeNode } from "../../lib/menuTree";
import { emitToast } from "../../lib/toastBus";
import { usePermission } from "../../hooks/usePermission";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type RuleType = "time_based" | "day_based" | "combined";
type AppliesTo = "all_items" | "category" | "specific_items";

type PromoRuleRow = {
  id: string;
  name: string;
  ruleType: RuleType;
  activeDays: number[];
  startTime: string | null;
  endTime: string | null;
  appliesTo: AppliesTo;
  categoryIds: string[];
  itemIds: string[];
  discountType: "percentage" | "flat";
  discountValue: number;
  serviceModeRestriction: ("dine_in" | "takeaway" | "delivery")[];
  effectiveFrom: string | null;
  effectiveUntil: string | null;
  status: "active" | "inactive";
  applyMode?: "per_line" | "order_once";
};

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatHm(hhmm: string | null) {
  if (!hhmm) return "";
  try {
    const d = parse(hhmm, "HH:mm", new Date());
    return format(d, "h:mm a");
  } catch {
    return hhmm;
  }
}

function summarizeDays(days: number[]) {
  if (days.length === 0) return "—";
  if (days.length === 7) return "Every day";
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => DOW[d] ?? d)
    .join(", ");
}

function summarizeWindow(row: PromoRuleRow) {
  if (row.ruleType === "day_based") return summarizeDays(row.activeDays);
  if (!row.startTime || !row.endTime) return summarizeDays(row.activeDays);
  return `${summarizeDays(row.activeDays)} · ${formatHm(row.startTime)} – ${formatHm(row.endTime)}`;
}

function appliesSummary(row: PromoRuleRow) {
  if (row.appliesTo === "all_items") return "All items";
  if (row.appliesTo === "category") return `${row.categoryIds.length} categories`;
  return `${row.itemIds.length} items`;
}

function discountSummary(row: PromoRuleRow) {
  if (row.discountType === "percentage") return `${row.discountValue}% off`;
  return `${formatCurrency(row.discountValue)} off`;
}

function restrictionSummary(row: PromoRuleRow) {
  if (!row.serviceModeRestriction.length) return null;
  const map = { dine_in: "Dine-in", takeaway: "Takeaway", delivery: "Delivery" } as const;
  return `Excludes: ${row.serviceModeRestriction.map((m) => map[m]).join(", ")}`;
}

function statusDisplay(row: PromoRuleRow): { label: string; variant: "success" | "warning" | "neutral" } {
  if (row.status === "inactive") return { label: "Inactive", variant: "neutral" };
  if (row.effectiveFrom) {
    const from = new Date(row.effectiveFrom);
    if (from > new Date()) return { label: "Scheduled", variant: "warning" };
  }
  return { label: "Active", variant: "success" };
}

type MenuItemOpt = { id: string; categoryId: string; name: string };

export function PromoRulesSettingsPage() {
  const outletId = useEffectiveOutletId();
  const queryClient = useQueryClient();
  const canManage = usePermission("canManageMenu");

  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState<PromoRuleRow | null>(null);

  const [name, setName] = useState("");
  const [ruleType, setRuleType] = useState<RuleType>("combined");
  const [activeDays, setActiveDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState("15:00");
  const [endTime, setEndTime] = useState("18:00");
  const [appliesTo, setAppliesTo] = useState<AppliesTo>("all_items");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [itemIds, setItemIds] = useState<string[]>([]);
  const [discountType, setDiscountType] = useState<"percentage" | "flat">("percentage");
  const [discountValue, setDiscountValue] = useState("10");
  const [excludeDineIn, setExcludeDineIn] = useState(false);
  const [excludeTakeaway, setExcludeTakeaway] = useState(false);
  const [excludeDelivery, setExcludeDelivery] = useState(false);
  const [effectiveFrom, setEffectiveFrom] = useState<Date | null>(null);
  const [effectiveUntil, setEffectiveUntil] = useState<Date | null>(null);
  const [applyMode, setApplyMode] = useState<"per_line" | "order_once">("order_once");

  const listQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.promoRules(outletId) : ["promoRules", "none"],
    queryFn: async () => {
      const res = await api.get<{ rules: PromoRuleRow[]; hasActiveRules: boolean }>("/settings/promo-rules");
      return res.data.rules;
    },
    enabled: Boolean(outletId && canManage),
  });

  const categoriesQuery = useQuery({
    queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
    queryFn: async () => {
      const res = await api.get<CategoryTreeNode[]>("/menu/categories");
      return res.data;
    },
    enabled: Boolean(outletId && canManage),
  });

  const itemsQuery = useQuery({
    queryKey: outletId ? queryKeys.menu.items(outletId) : ["menu", "items", "none"],
    queryFn: async () => {
      const res = await api.get<MenuItemOpt[]>("/menu/items");
      return res.data;
    },
    enabled: Boolean(outletId && canManage),
  });

  const categoryPills = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    const walk = (nodes: CategoryTreeNode[]) => {
      for (const n of nodes) {
        out.push({ id: n.id, label: n.name });
        walk(n.children);
      }
    };
    walk(categoriesQuery.data ?? []);
    return out;
  }, [categoriesQuery.data]);

  const itemOptions = useMemo(() => {
    return (itemsQuery.data ?? []).map((i) => ({ id: i.id, label: i.name }));
  }, [itemsQuery.data]);

  const invalidate = async () => {
    if (outletId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.promoRules(outletId) });
      await queryClient.invalidateQueries({ queryKey: ["promoRules", outletId] });
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      await queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
    }
  };

  const createMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await api.post<PromoRuleRow>("/settings/promo-rules", body);
      return res.data;
    },
    onSuccess: async (_, variables) => {
      await invalidate();
      const n = String((variables as { name?: string }).name ?? "Rule");
      emitToast(`Promo rule created — ${n}`, "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const patchMutation = useMutation({
    mutationFn: async (p: { id: string; body: Record<string, unknown> }) => {
      const res = await api.patch<PromoRuleRow>(`/settings/promo-rules/${p.id}`, p.body);
      return res.data;
    },
    onSuccess: async () => {
      await invalidate();
      emitToast("Promo rule updated.", "info");
      closePanel();
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const statusMutation = useMutation({
    mutationFn: async (p: { id: string; status: "active" | "inactive" }) => {
      await api.patch(`/settings/promo-rules/${p.id}`, { status: p.status });
    },
    onSuccess: () => void invalidate(),
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/settings/promo-rules/${id}`);
    },
    onSuccess: () => void invalidate(),
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const closePanel = () => {
    setPanelOpen(false);
    setEditing(null);
    setName("");
    setRuleType("combined");
    setActiveDays([1, 2, 3, 4, 5]);
    setStartTime("15:00");
    setEndTime("18:00");
    setAppliesTo("all_items");
    setCategoryIds([]);
    setItemIds([]);
    setDiscountType("percentage");
    setDiscountValue("10");
    setExcludeDineIn(false);
    setExcludeTakeaway(false);
    setExcludeDelivery(false);
    setEffectiveFrom(null);
    setEffectiveUntil(null);
    setApplyMode("order_once");
  };

  const openCreate = () => {
    closePanel();
    setPanelOpen(true);
  };

  const openEdit = (row: PromoRuleRow) => {
    setEditing(row);
    setName(row.name);
    setRuleType(row.ruleType);
    setActiveDays(row.activeDays.length ? [...row.activeDays] : [1, 2, 3, 4, 5]);
    setStartTime(row.startTime ?? "15:00");
    setEndTime(row.endTime ?? "18:00");
    setAppliesTo(row.appliesTo);
    setCategoryIds([...row.categoryIds]);
    setItemIds([...row.itemIds]);
    setDiscountType(row.discountType);
    setDiscountValue(String(row.discountValue));
    setExcludeDineIn(row.serviceModeRestriction.includes("dine_in"));
    setExcludeTakeaway(row.serviceModeRestriction.includes("takeaway"));
    setExcludeDelivery(row.serviceModeRestriction.includes("delivery"));
    setEffectiveFrom(row.effectiveFrom ? new Date(row.effectiveFrom) : null);
    setEffectiveUntil(row.effectiveUntil ? new Date(row.effectiveUntil) : null);
    setApplyMode(row.applyMode === "per_line" ? "per_line" : "order_once");
    setPanelOpen(true);
  };

  const buildBody = (): Record<string, unknown> | null => {
    if (!name.trim()) {
      emitToast("Enter a rule name.", "info");
      return null;
    }
    const val = parseFloat(discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      emitToast("Enter a valid discount value.", "info");
      return null;
    }
    if (discountType === "percentage" && val > 100) {
      emitToast("Percentage cannot exceed 100.", "info");
      return null;
    }

    const daysForApi =
      ruleType === "time_based" ? ALL_DAYS : activeDays.length ? activeDays : null;
    if (!daysForApi?.length) {
      emitToast("Select at least one day.", "info");
      return null;
    }

    let start: string | null = null;
    let end: string | null = null;
    if (ruleType === "time_based" || ruleType === "combined") {
      start = startTime;
      end = endTime;
      if (!start || !end) {
        emitToast("Start and end time are required.", "info");
        return null;
      }
    }

    if (appliesTo === "category" && categoryIds.length === 0) {
      emitToast("Select at least one category.", "info");
      return null;
    }
    if (appliesTo === "specific_items" && itemIds.length === 0) {
      emitToast("Select at least one item.", "info");
      return null;
    }

    const restriction: ("dine_in" | "takeaway" | "delivery")[] = [];
    if (excludeDineIn) restriction.push("dine_in");
    if (excludeTakeaway) restriction.push("takeaway");
    if (excludeDelivery) restriction.push("delivery");

    return {
      name: name.trim(),
      ruleType,
      activeDays: daysForApi,
      startTime: start,
      endTime: end,
      appliesTo,
      categoryIds: appliesTo === "category" ? categoryIds : [],
      itemIds: appliesTo === "specific_items" ? itemIds : [],
      discountType,
      discountValue: val,
      serviceModeRestriction: restriction,
      effectiveFrom: effectiveFrom ? effectiveFrom.toISOString() : null,
      effectiveUntil: effectiveUntil ? effectiveUntil.toISOString() : null,
      applyMode,
    };
  };

  const submit = () => {
    const body = buildBody();
    if (!body) return;
    if (editing) {
      patchMutation.mutate({ id: editing.id, body });
    } else {
      createMutation.mutate(body);
    }
  };

  const toggleCategory = (id: string) => {
    setCategoryIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const previewDiscount =
    discountType === "percentage"
      ? `Customers save ${discountValue}% on eligible items`
      : `Customers save ${formatCurrency(parseFloat(discountValue) || 0)} per eligible item`;

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet.</p>;
  }
  if (!canManage) {
    return <p className="text-body text-muted">You don&apos;t have permission.</p>;
  }

  const rows = listQuery.data ?? [];
  const busy = createMutation.isPending || patchMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Promo rules</h1>
          <p className="mt-1 text-body text-muted">
            Staff choose when to apply these on the order or bill; nothing runs until they turn a promo on.
          </p>
        </div>
        <Button type="button" onClick={openCreate}>
          Add rule
        </Button>
      </div>

      {listQuery.isLoading ? (
        <p className="text-muted">Loading…</p>
      ) : listQuery.isError ? (
        <p className="text-danger">Could not load promo rules.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {rows.map((row) => {
            const st = statusDisplay(row);
            const restrict = restrictionSummary(row);
            return (
              <li key={row.id}>
                <Card className="flex h-full flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-primary">{row.name}</p>
                      <Badge variant={st.variant} className="mt-1">
                        {st.label}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-label text-muted">Active</span>
                      <Toggle
                        checked={row.status === "active"}
                        disabled={statusMutation.isPending}
                        aria-label={`${row.name} active`}
                        onChange={(on) =>
                          statusMutation.mutate({ id: row.id, status: on ? "active" : "inactive" })
                        }
                      />
                    </div>
                  </div>
                  <p className="text-body text-muted">{summarizeWindow(row)}</p>
                  <p className="text-body text-primary">{appliesSummary(row)}</p>
                  <p className="text-body font-medium text-accent">{discountSummary(row)}</p>
                  <p className="text-[11px] text-muted">
                    {row.applyMode === "per_line"
                      ? "Applies per matching line"
                      : "One discount on eligible subtotal (recommended for BOGO-style)"}
                  </p>
                  {restrict ? <p className="text-label text-muted">{restrict}</p> : null}
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <Button type="button" size="sm" variant="secondary" onClick={() => openEdit(row)}>
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`Deactivate “${row.name}”?`)) deleteMutation.mutate(row.id);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <SlideOver
        isOpen={panelOpen}
        onClose={closePanel}
        title={editing ? "Edit promo rule" : "Add promo rule"}
        className="max-w-4xl"
      >
        <div className="space-y-6">
          <section>
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Rule identity</h3>
            <Input className="mt-2" label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          </section>

          <Divider />

          <section className="space-y-3">
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">When does this rule apply?</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={ruleType === "time_based" ? "primary" : "secondary"}
                onClick={() => setRuleType("time_based")}
              >
                Time-based
              </Button>
              <Button
                type="button"
                size="sm"
                variant={ruleType === "day_based" ? "primary" : "secondary"}
                onClick={() => setRuleType("day_based")}
              >
                Day-based
              </Button>
              <Button
                type="button"
                size="sm"
                variant={ruleType === "combined" ? "primary" : "secondary"}
                onClick={() => setRuleType("combined")}
              >
                Combined
              </Button>
            </div>
            {ruleType === "day_based" || ruleType === "combined" ? (
              <div className="mt-2">
                <p className="mb-2 text-label text-muted">Days</p>
                <DaySelector value={activeDays} onChange={setActiveDays} />
              </div>
            ) : null}
            {ruleType === "time_based" || ruleType === "combined" ? (
              <div className="mt-3 flex flex-wrap gap-4">
                <div>
                  <p className="mb-1 text-label text-muted">Start</p>
                  <TimePicker value={startTime} onChange={setStartTime} />
                </div>
                <div>
                  <p className="mb-1 text-label text-muted">End</p>
                  <TimePicker value={endTime} onChange={setEndTime} />
                </div>
              </div>
            ) : null}
          </section>

          <Divider />

          <section className="space-y-3">
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Effective dates (optional)</h3>
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <p className="mb-1 text-label text-muted">From</p>
                <DatePicker value={effectiveFrom} onChange={setEffectiveFrom} />
              </div>
              <div>
                <p className="mb-1 text-label text-muted">Until</p>
                <DatePicker value={effectiveUntil} onChange={setEffectiveUntil} />
              </div>
            </div>
          </section>

          <Divider />

          <section className="space-y-3">
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">What does it apply to?</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={appliesTo === "all_items" ? "primary" : "secondary"}
                onClick={() => setAppliesTo("all_items")}
              >
                All items
              </Button>
              <Button
                type="button"
                size="sm"
                variant={appliesTo === "category" ? "primary" : "secondary"}
                onClick={() => setAppliesTo("category")}
              >
                By category
              </Button>
              <Button
                type="button"
                size="sm"
                variant={appliesTo === "specific_items" ? "primary" : "secondary"}
                onClick={() => setAppliesTo("specific_items")}
              >
                Specific items
              </Button>
            </div>
            {appliesTo === "category" ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {categoryPills.map((c) => {
                  const on = categoryIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCategory(c.id)}
                      className={`rounded-full border px-3 py-1.5 text-body transition-colors ${
                        on
                          ? "border-accent bg-accent/15 text-accent ring-1 ring-inset ring-accent/30"
                          : "border-border bg-card text-primary"
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
            {appliesTo === "specific_items" ? (
              <MultiSelectSearch
                className="mt-2"
                options={itemOptions}
                selectedIds={itemIds}
                onChange={setItemIds}
                placeholder="Search menu items…"
              />
            ) : null}
          </section>

          <Divider />

          <section className="space-y-3">
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">
              Service mode restriction (optional)
            </h3>
            <p className="text-label text-muted">Selected modes are excluded from this promotion.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={excludeDineIn ? "primary" : "secondary"}
                onClick={() => setExcludeDineIn((x) => !x)}
              >
                Dine-in
              </Button>
              <Button
                type="button"
                size="sm"
                variant={excludeTakeaway ? "primary" : "secondary"}
                onClick={() => setExcludeTakeaway((x) => !x)}
              >
                Takeaway
              </Button>
              <Button
                type="button"
                size="sm"
                variant={excludeDelivery ? "primary" : "secondary"}
                onClick={() => setExcludeDelivery((x) => !x)}
              >
                Delivery
              </Button>
            </div>
          </section>

          <Divider />

          <section className="space-y-3">
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">Discount</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={discountType === "percentage" ? "primary" : "secondary"}
                onClick={() => setDiscountType("percentage")}
              >
                Percentage
              </Button>
              <Button
                type="button"
                size="sm"
                variant={discountType === "flat" ? "primary" : "secondary"}
                onClick={() => setDiscountType("flat")}
              >
                Flat amount
              </Button>
            </div>
            <label className="block max-w-xs">
              <span className="mb-1 block text-label text-muted">Value</span>
              <div className="relative">
                {discountType === "flat" ? (
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">₹</span>
                ) : null}
                <input
                  className={`w-full rounded-lg border border-border bg-card py-2 text-body text-primary ${discountType === "flat" ? "pl-8 pr-3" : "px-3 pr-8"}`}
                  inputMode="decimal"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                />
                {discountType === "percentage" ? (
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted">%</span>
                ) : null}
              </div>
            </label>
            <p className="text-body text-muted">{previewDiscount}</p>
          </section>

          <Divider />

          <section className="space-y-3">
            <h3 className="text-label font-semibold uppercase tracking-wide text-muted">How it applies</h3>
            <p className="text-body text-muted">
              Choose whether staff get one discount row on the bill for all eligible items, or a separate discount
              on every matching line.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={applyMode === "order_once" ? "primary" : "secondary"}
                onClick={() => setApplyMode("order_once")}
              >
                One bill discount
              </Button>
              <Button
                type="button"
                size="sm"
                variant={applyMode === "per_line" ? "primary" : "secondary"}
                onClick={() => setApplyMode("per_line")}
              >
                Per matching line
              </Button>
            </div>
          </section>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={closePanel}>
              Cancel
            </Button>
            <Button type="button" onClick={submit} loading={busy}>
              {editing ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      </SlideOver>
    </div>
  );
}
