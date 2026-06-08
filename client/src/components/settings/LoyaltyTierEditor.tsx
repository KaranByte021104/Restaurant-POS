import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { Info, Lock, Plus, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { getApiErrorMessage } from "../../lib/apiErrors";

type TierRow = {
  tierName: string;
  tierOrder: number;
  minSpend: number;
  colorHex: string | null;
};

type LoyaltyTierConfigRow = TierRow & {
  id: string;
  merchantId: string;
  maxSpend: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type FormShape = { tiers: TierRow[] };

function toTwo(n: number) {
  return Number(n.toFixed(2));
}

function computedMaxSpend(tiers: TierRow[], idx: number) {
  if (idx >= tiers.length - 1) return null;
  return toTwo(Math.max(0, Number(tiers[idx + 1]?.minSpend ?? 0) - 0.01));
}

function nextMinFromMax(maxSpend: number) {
  return toTwo(maxSpend + 0.01);
}

export function LoyaltyTierEditor({ merchantId, enabled }: { merchantId: string; enabled: boolean }) {
  const queryClient = useQueryClient();
  const tiersQuery = useQuery({
    queryKey: queryKeys.loyaltyTiers(merchantId),
    queryFn: async () => (await api.get<LoyaltyTierConfigRow[]>("/settings/loyalty-tiers")).data,
    enabled: Boolean(merchantId && enabled),
  });

  const form = useForm<FormShape>({
    defaultValues: { tiers: [] },
    mode: "onChange",
  });
  const { control, register, handleSubmit, setValue, watch, reset, setError, clearErrors, formState } = form;
  const { fields, remove, replace } = useFieldArray({ control, name: "tiers" });
  const tiers = watch("tiers");
  const [maxSpendDrafts, setMaxSpendDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!tiersQuery.data) return;
    const rows = tiersQuery.data
      .sort((a, b) => a.tierOrder - b.tierOrder)
      .map((t) => ({
        tierName: t.tierName,
        tierOrder: t.tierOrder,
        minSpend: t.minSpend,
        colorHex: t.colorHex,
      }));
    if (rows.length >= 1) {
      rows[0]!.minSpend = 0;
    }
    replace(rows);
    setMaxSpendDrafts({});
  }, [tiersQuery.data, replace]);

  useEffect(() => {
    clearErrors();
    const lowered = new Map<string, number[]>();
    tiers.forEach((row, idx) => {
      const name = row.tierName.trim().toLowerCase();
      if (!name) return;
      const arr = lowered.get(name) ?? [];
      arr.push(idx);
      lowered.set(name, arr);
    });
    for (const idxs of lowered.values()) {
      if (idxs.length > 1) {
        idxs.forEach((idx) => setError(`tiers.${idx}.tierName`, { message: "Tier names must be unique." }));
      }
    }
    for (let i = 1; i < tiers.length; i += 1) {
      if (Number(tiers[i]?.minSpend ?? 0) <= Number(tiers[i - 1]?.minSpend ?? 0)) {
        setError(`tiers.${i}.minSpend`, { message: "Must be greater than previous tier minimum spend." });
      }
    }
    if (tiers.length > 0 && Number(tiers[0]?.minSpend ?? 0) !== 0) {
      setValue("tiers.0.minSpend", 0, { shouldDirty: true, shouldValidate: true });
      setError("tiers.0.minSpend", { message: "Base tier minimum spend is always 0." });
    }
  }, [tiers, clearErrors, setError, setValue]);

  const saveMutation = useMutation({
    mutationFn: async (payload: FormShape) =>
      (
        await api.put<{ accepted: boolean; jobId: string }>("/settings/loyalty-tiers", {
          tiers: payload.tiers.map((t, idx, arr) => ({
            tierName: t.tierName.trim(),
            tierOrder: idx + 1,
            minSpend: idx === 0 ? 0 : toTwo(Number(t.minSpend ?? 0)),
            maxSpend: idx === arr.length - 1 ? null : computedMaxSpend(arr, idx),
            colorHex: t.colorHex?.trim() || null,
          })),
        })
      ).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.loyaltyTiers(merchantId) });
      void queryClient.invalidateQueries({ queryKey: ["customerDetail"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customerSearch"] });
      emitToast("Loyalty tiers updated — customer tiers are being re-evaluated.", "info");
      emitToast("This may take a moment for large customer lists.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e), "error"),
  });

  const canAdd = fields.length < 6;
  const canDelete = fields.length > 2;
  const palette = ["#B45309", "#64748B", "#B45309", "#7C3AED", "#0F766E", "#E11D48"];

  const isDirty = useMemo(() => formState.isDirty, [formState.isDirty]);

  const handleMaxSpendChange = (fieldId: string, idx: number, raw: string) => {
    if (idx >= tiers.length - 1) return;
    setMaxSpendDrafts((old) => ({ ...old, [fieldId]: raw }));
    if (raw.trim() === "") return;
    const currentMin = Number(tiers[idx]?.minSpend ?? 0);
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const safeMax = toTwo(Math.max(currentMin, parsed));
    const nextMin = nextMinFromMax(safeMax);
    setValue(`tiers.${idx + 1}.minSpend`, nextMin, { shouldDirty: true, shouldValidate: true });
  };

  const handleMaxSpendBlur = (fieldId: string, idx: number) => {
    if (idx >= tiers.length - 1) return;
    const raw = (maxSpendDrafts[fieldId] ?? "").trim();
    const currentMin = Number(tiers[idx]?.minSpend ?? 0);
    if (raw === "") {
      const fallback = Number(computedMaxSpend(tiers, idx) ?? currentMin).toFixed(2);
      setMaxSpendDrafts((old) => ({ ...old, [fieldId]: fallback }));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      const fallback = Number(computedMaxSpend(tiers, idx) ?? currentMin).toFixed(2);
      setMaxSpendDrafts((old) => ({ ...old, [fieldId]: fallback }));
      return;
    }
    const safeMax = toTwo(Math.max(currentMin, parsed));
    const nextMin = nextMinFromMax(safeMax);
    setValue(`tiers.${idx + 1}.minSpend`, nextMin, { shouldDirty: true, shouldValidate: true });
    setMaxSpendDrafts((old) => ({ ...old, [fieldId]: safeMax.toFixed(2) }));
  };

  if (!enabled) return null;
  if (tiersQuery.isLoading) return <p className="text-body text-muted">Loading tier configuration…</p>;
  if (tiersQuery.isError) return <p className="text-body text-danger">{getApiErrorMessage(tiersQuery.error)}</p>;

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface/40 p-3">
      <div className="flex items-start gap-2">
        <h4 className="text-body font-semibold text-primary">Tier Configuration</h4>
        <span title="Define the spending ranges that qualify customers for each loyalty tier. Changes apply immediately to all customers.">
          <Info className="mt-0.5 h-4 w-4 text-muted" />
        </span>
      </div>

      <div className="space-y-3">
        {fields.map((field, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === fields.length - 1;
          const maxSpend = computedMaxSpend(tiers, idx);
          const maxSpendDisplay = maxSpendDrafts[field.id] ?? Number(maxSpend ?? 0).toFixed(2);
          return (
            <div key={field.id} className="grid gap-2 rounded-lg border border-border bg-card p-3 md:grid-cols-12">
              <Input
                className="md:col-span-3"
                label="Tier Name"
                {...register(`tiers.${idx}.tierName`)}
                error={formState.errors.tiers?.[idx]?.tierName?.message}
              />
              <div className="md:col-span-3">
                <Input
                  label="Minimum Spend"
                  type="number"
                  step="0.01"
                  disabled={isFirst}
                  value={isFirst ? "0" : undefined}
                  {...register(`tiers.${idx}.minSpend`, { valueAsNumber: true })}
                  error={formState.errors.tiers?.[idx]?.minSpend?.message}
                />
                {isFirst ? (
                  <p className="mt-1 inline-flex items-center gap-1 text-label text-muted">
                    <Lock className="h-3 w-3" /> The base tier always starts at Rs 0.
                  </p>
                ) : null}
              </div>
              <div className="md:col-span-3">
                <label className="text-label uppercase tracking-wide text-muted">Maximum Spend</label>
                {isLast ? (
                  <p className="rounded-lg border border-border bg-surface px-3 py-2 text-body text-primary">
                    No limit
                  </p>
                ) : (
                  <Input
                    type="number"
                    step="0.01"
                    value={maxSpendDisplay}
                    onChange={(e) => handleMaxSpendChange(field.id, idx, e.target.value)}
                    onBlur={() => handleMaxSpendBlur(field.id, idx)}
                  />
                )}
              </div>
              <div className="md:col-span-2">
                <label className="text-label uppercase tracking-wide text-muted">Colour</label>
                <div className="mt-1 flex flex-wrap gap-1">
                  {palette.map((c) => (
                    <button
                      key={`${field.id}-${c}`}
                      type="button"
                      className="h-6 w-6 rounded border border-border"
                      style={{ backgroundColor: c }}
                      onClick={() => setValue(`tiers.${idx}.colorHex`, c, { shouldDirty: true })}
                    />
                  ))}
                </div>
                <Input className="mt-1" placeholder="#64748B" {...register(`tiers.${idx}.colorHex`)} />
              </div>
              <div className="md:col-span-1 md:self-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!canDelete}
                  title={!canDelete ? "Minimum 2 tiers required" : "Delete tier"}
                  onClick={() => {
                    if (!canDelete) return;
                    remove(idx);
                    const next = watch("tiers");
                    next.forEach((_, i) => setValue(`tiers.${i}.tierOrder`, i + 1, { shouldDirty: true }));
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          );
        })}

        {canAdd ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="gap-1"
            onClick={() => {
              const rows = [...watch("tiers")];
              const last = rows[rows.length - 1];
              const newMin = Math.max(0, Number(last?.minSpend ?? 0) + 1);
              const highest = rows.pop();
              reset({
                tiers: [
                  ...rows,
                  {
                    tierName: "",
                    tierOrder: rows.length + 1,
                    minSpend: newMin,
                    colorHex: "#64748B",
                  },
                  highest ?? {
                    tierName: "Top Tier",
                    tierOrder: rows.length + 2,
                    minSpend: newMin + 1,
                    colorHex: "#7C3AED",
                  },
                ].map((r, i) => ({ ...r, tierOrder: i + 1 })),
              });
            }}
          >
            <Plus className="h-4 w-4" />
            Add Tier
          </Button>
        ) : null}

        <div className="flex justify-end">
          <Button
            type="button"
            loading={saveMutation.isPending}
            disabled={!isDirty || !formState.isValid}
            onClick={() => void handleSubmit((v) => saveMutation.mutate(v))()}
          >
            Save Tier Configuration
          </Button>
        </div>
      </div>
    </div>
  );
}
