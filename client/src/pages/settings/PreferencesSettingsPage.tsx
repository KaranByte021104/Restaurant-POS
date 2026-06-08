import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Toggle } from "../../components/ui/Toggle";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";
import { cn } from "../../lib/cn";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import type { CategoryTreeNode } from "../../lib/menuTree";
import { getPrintSettings, savePrintSettings, type PrintSettings } from "../../lib/printSettings";
import { LoyaltyTierEditor } from "../../components/settings/LoyaltyTierEditor";

type PreferencesDto = {
  duplicateOrderWindowMinutes: number;
  enableKot: boolean;
  receiptFooterText: string | null;
  receiptFormat: "print" | "digital" | "both";
  billPrefix: string;
  discountRequiresManager: boolean;
  discountManagerThresholdPercent: number;
  tipEnabled: boolean;
  tipAttribution: "pooled" | "staff_attributed";
  inventoryEnabled: boolean;
  loyaltyEnabled: boolean;
  loyaltyEarnRate: number | null;
  loyaltyRedeemRate: number | null;
  loyaltyMinRedeem: number;
  defaultReservationSlotMinutes: number;
};

function SectionCard({
  title,
  defaultOpen,
  children,
}: {
  title: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="p-0">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-5 py-4 text-left text-heading font-semibold text-primary"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <ChevronDown className="h-5 w-5 shrink-0" /> : <ChevronRight className="h-5 w-5 shrink-0" />}
        {title}
      </button>
      {open ? <div className="border-t border-border px-5 py-4">{children}</div> : null}
    </Card>
  );
}

const orderingSchema = z.object({
  duplicateOrderWindowMinutes: z.coerce.number().int().min(1).max(60),
  enableKot: z.boolean(),
  receiptFooterText: z.string().optional(),
});

const billingSchema = z.object({
  receiptFormat: z.enum(["print", "digital", "both"]),
  billPrefix: z.string().min(1).max(40),
  discountRequiresManager: z.boolean(),
  discountManagerThresholdPercent: z.coerce.number().min(0).max(100),
  tipEnabled: z.boolean(),
  tipAttribution: z.enum(["pooled", "staff_attributed"]),
});

const inventorySchema = z.object({
  inventoryEnabled: z.boolean(),
});

const loyaltySchema = z
  .object({
    loyaltyEnabled: z.boolean(),
    loyaltyEarnRate: z.coerce.number().optional(),
    loyaltyRedeemRate: z.coerce.number().optional(),
    loyaltyMinRedeem: z.coerce.number().min(0),
  })
  .superRefine((data, ctx) => {
    if (!data.loyaltyEnabled) return;
    const er = data.loyaltyEarnRate;
    const rr = data.loyaltyRedeemRate;
    if (er == null || !Number.isFinite(er) || er <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["loyaltyEarnRate"], message: "Required when loyalty is on" });
    }
    if (rr == null || !Number.isFinite(rr) || rr <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["loyaltyRedeemRate"],
        message: "Required when loyalty is on",
      });
    }
  });

const reservationsSchema = z.object({
  defaultReservationSlotMinutes: z.coerce.number().int().min(5).max(1440),
});

type SegmentedProps<T extends string> = {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
};

function kitchenStationsFromCategories(roots: CategoryTreeNode[]): string[] {
  const out = new Set<string>();
  const walk = (n: CategoryTreeNode) => {
    const k = n.kitchenStation?.trim();
    if (k) out.add(k);
    for (const c of n.children) walk(c);
  };
  roots.forEach(walk);
  return [...out].sort((a, b) => a.localeCompare(b));
}

function Segmented<T extends string>({ value, onChange, options }: SegmentedProps<T>) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={cn(
            "rounded-md px-3 py-1.5 text-label transition-colors",
            value === o.value ? "bg-card font-medium text-accent shadow-sm" : "text-muted hover:text-primary",
          )}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PreferencesSettingsPage() {
  const queryClient = useQueryClient();
  const outletId = useEffectiveOutletId() ?? "";
  const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
  const userRole = useAuthStore((s) => s.user?.role);
  const loyaltyRatesAutoSaveAsOwner = userRole === "owner";

  const prefsQuery = useQuery({
    queryKey: queryKeys.settings.preferences.detail(outletId),
    queryFn: async () => {
      const res = await api.get<PreferencesDto>("/settings/preferences");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const patchSection = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await api.patch<PreferencesDto>("/settings/preferences", body);
      return res.data;
    },
  });

  const invalidatePrefs = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.settings.preferences.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.settings.preferences.detail(outletId) });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    queryClient.refetchQueries({ queryKey: ["orders"], type: "active" });
  };

  const persistPatch = (body: Record<string, unknown>, successMessage: string) => {
    patchSection.mutate(body, {
      onSuccess: () => {
        invalidatePrefs();
        emitToast(successMessage, "info");
      },
      onError: (e) => emitToast(getApiErrorMessage(e), "error"),
    });
  };

  /** Owners: loyalty earn / redeem / min fields save on blur (no Save rates button). */
  const persistLoyaltyRatesIfValid = () => {
    const v = loyaltyForm.getValues();
    if (!v.loyaltyEnabled) return;
    const parsed = loyaltySchema.safeParse(v);
    if (!parsed.success) return;
    persistPatch(
      {
        loyaltyEnabled: true,
        loyaltyEarnRate: parsed.data.loyaltyEarnRate,
        loyaltyRedeemRate: parsed.data.loyaltyRedeemRate,
        loyaltyMinRedeem: parsed.data.loyaltyMinRedeem,
      },
      "Loyalty rates saved.",
    );
  };

  const orderingForm = useForm<z.infer<typeof orderingSchema>>({
    resolver: zodResolver(orderingSchema),
    values: prefsQuery.data
      ? {
          duplicateOrderWindowMinutes: prefsQuery.data.duplicateOrderWindowMinutes,
          enableKot: prefsQuery.data.enableKot,
          receiptFooterText: prefsQuery.data.receiptFooterText ?? "",
        }
      : undefined,
  });

  const billingForm = useForm<z.infer<typeof billingSchema>>({
    resolver: zodResolver(billingSchema),
    values: prefsQuery.data
      ? {
          receiptFormat: prefsQuery.data.receiptFormat,
          billPrefix: prefsQuery.data.billPrefix,
          discountRequiresManager: prefsQuery.data.discountRequiresManager,
          discountManagerThresholdPercent: prefsQuery.data.discountManagerThresholdPercent,
          tipEnabled: prefsQuery.data.tipEnabled,
          tipAttribution: prefsQuery.data.tipAttribution,
        }
      : undefined,
  });

  const inventoryForm = useForm<z.infer<typeof inventorySchema>>({
    resolver: zodResolver(inventorySchema),
    values: prefsQuery.data ? { inventoryEnabled: prefsQuery.data.inventoryEnabled } : undefined,
  });

  const loyaltyForm = useForm<z.infer<typeof loyaltySchema>>({
    resolver: zodResolver(loyaltySchema),
    values: prefsQuery.data
      ? {
          loyaltyEnabled: prefsQuery.data.loyaltyEnabled,
          loyaltyEarnRate: prefsQuery.data.loyaltyEarnRate ?? undefined,
          loyaltyRedeemRate: prefsQuery.data.loyaltyRedeemRate ?? undefined,
          loyaltyMinRedeem: prefsQuery.data.loyaltyMinRedeem,
        }
      : undefined,
  });

  const reservationsForm = useForm<z.infer<typeof reservationsSchema>>({
    resolver: zodResolver(reservationsSchema),
    values: prefsQuery.data
      ? { defaultReservationSlotMinutes: prefsQuery.data.defaultReservationSlotMinutes }
      : undefined,
  });

  const [loyaltyResetModalOpen, setLoyaltyResetModalOpen] = useState(false);

  const discountOn = billingForm.watch("discountRequiresManager");
  const tipOn = billingForm.watch("tipEnabled");
  const loyaltyOn = loyaltyForm.watch("loyaltyEnabled");

  const loyaltyEarnReg = loyaltyForm.register("loyaltyEarnRate");
  const loyaltyRedeemReg = loyaltyForm.register("loyaltyRedeemRate");
  const loyaltyMinReg = loyaltyForm.register("loyaltyMinRedeem");

  const onLoyaltyRateBlur = () => {
    if (!loyaltyRatesAutoSaveAsOwner) return;
    persistLoyaltyRatesIfValid();
  };

  const categoriesForPrint = useQuery({
    queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
    queryFn: async () => {
      const res = await api.get<CategoryTreeNode[]>("/menu/categories");
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const kotStationOptions = useMemo(
    () => kitchenStationsFromCategories(categoriesForPrint.data ?? []),
    [categoriesForPrint.data],
  );

  const [printSettings, setPrintSettingsState] = useState<PrintSettings>(() => getPrintSettings());
  useEffect(() => {
    setPrintSettingsState(getPrintSettings());
  }, [outletId]);

  const updatePrintSettings = (patch: Partial<PrintSettings>) => {
    setPrintSettingsState(savePrintSettings(patch));
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to manage preferences.</p>;
  }

  if (prefsQuery.isLoading) return <p className="text-body text-muted">Loading preferences…</p>;
  if (prefsQuery.isError) return <p className="text-body text-danger">{getApiErrorMessage(prefsQuery.error)}</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-title font-semibold text-primary">Preferences</h1>

      <SectionCard title="Ordering" defaultOpen>
        <form
          className="space-y-4"
          onSubmit={orderingForm.handleSubmit((v) =>
            patchSection.mutate(
              {
                duplicateOrderWindowMinutes: v.duplicateOrderWindowMinutes,
                enableKot: v.enableKot,
                receiptFooterText: v.receiptFooterText?.trim() || null,
              },
              {
                onSuccess: () => {
                  invalidatePrefs();
                  emitToast("Ordering preferences saved.", "info");
                },
                onError: (e) => emitToast(getApiErrorMessage(e), "error"),
              },
            ),
          )}
        >
          <Input
            label="Minutes to detect duplicate orders"
            type="number"
            min={1}
            max={60}
            {...orderingForm.register("duplicateOrderWindowMinutes")}
            error={orderingForm.formState.errors.duplicateOrderWindowMinutes?.message}
          />
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-body font-medium text-primary">Send orders to kitchen display automatically</p>
              <p className="text-label text-muted">KOT enabled</p>
            </div>
            <Toggle
              checked={orderingForm.watch("enableKot")}
              onChange={(n) => {
                orderingForm.setValue("enableKot", n);
                persistPatch({ enableKot: n }, "Kitchen display (KOT) preference saved.");
              }}
              aria-label="KOT enabled"
              disabled={patchSection.isPending}
            />
          </div>
          <div>
            <label className="text-label uppercase tracking-wide text-muted">Receipt footer message</label>
            <textarea
              className="mt-1 min-h-[5rem] w-full rounded-lg border border-border bg-card px-3 py-2 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent"
              {...orderingForm.register("receiptFooterText")}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={patchSection.isPending}>
              Save
            </Button>
          </div>
        </form>
      </SectionCard>

      <SectionCard title="Printing (this device)" defaultOpen={false}>
        <div className="space-y-4">
          <p className="text-body text-muted">
            Saved only on this device in the browser. Controls automatic KOT printing after &quot;Send to kitchen&quot; when
            KOT is enabled for the outlet.
          </p>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-body font-medium text-primary">Auto-print KOT</p>
              <p className="text-label text-muted">Print after sending new items to the kitchen</p>
            </div>
            <Toggle
              checked={printSettings.autoPrintKot}
              onChange={(n) => updatePrintSettings({ autoPrintKot: n })}
              aria-label="Auto-print KOT"
            />
          </div>
          <div className="flex items-center justify-between gap-4 opacity-60">
            <div>
              <p className="text-body font-medium text-primary">Auto-print receipt</p>
              <p className="text-label text-muted">Coming soon</p>
            </div>
            <Toggle checked={false} onChange={() => {}} disabled aria-label="Auto-print receipt" />
          </div>
          <div>
            <label className="text-label uppercase tracking-wide text-muted">KOT station filter</label>
            <p className="mt-1 text-label text-muted">
              Only auto-print tickets for this station (leave as &quot;All&quot; to print every ticket).
            </p>
            <select
              className="mt-2 block w-full max-w-md rounded-lg border border-border bg-card px-3 py-2 text-body text-primary"
              value={printSettings.kotStationFilter}
              onChange={(e) => updatePrintSettings({ kotStationFilter: e.target.value })}
            >
              <option value="">All stations</option>
              {kotStationOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {categoriesForPrint.isLoading ? (
              <p className="mt-1 text-label text-muted">Loading stations from categories…</p>
            ) : null}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Billing & Discounts" defaultOpen={false}>
        <form
          className="space-y-4"
          onSubmit={billingForm.handleSubmit((v) =>
            patchSection.mutate(
              {
                receiptFormat: v.receiptFormat,
                billPrefix: v.billPrefix.trim(),
                discountRequiresManager: v.discountRequiresManager,
                discountManagerThresholdPercent: v.discountManagerThresholdPercent,
                tipEnabled: v.tipEnabled,
                tipAttribution: v.tipAttribution,
              },
              {
                onSuccess: () => {
                  invalidatePrefs();
                  emitToast("Billing preferences saved.", "info");
                },
                onError: (e) => emitToast(getApiErrorMessage(e), "error"),
              },
            ),
          )}
        >
          <div>
            <p className="mb-2 text-label font-medium text-primary">Receipt format</p>
            <Segmented
              value={billingForm.watch("receiptFormat")}
              onChange={(rf) => {
                billingForm.setValue("receiptFormat", rf);
                persistPatch({ receiptFormat: rf }, "Receipt format saved.");
              }}
              options={[
                { value: "print", label: "Print" },
                { value: "digital", label: "Digital" },
                { value: "both", label: "Both" },
              ]}
            />
          </div>
          <Input
            label="Invoice number prefix — e.g. INV"
            {...billingForm.register("billPrefix")}
            error={billingForm.formState.errors.billPrefix?.message}
          />
          <div className="flex items-center justify-between gap-4">
            <p className="text-body font-medium text-primary">Discount requires manager</p>
            <Toggle
              checked={billingForm.watch("discountRequiresManager")}
              onChange={(n) => {
                billingForm.setValue("discountRequiresManager", n);
                const threshold = billingForm.getValues("discountManagerThresholdPercent");
                persistPatch(
                  n ? { discountRequiresManager: true, discountManagerThresholdPercent: threshold } : { discountRequiresManager: false },
                  "Discount policy saved.",
                );
              }}
              aria-label="Discount requires manager"
              disabled={patchSection.isPending}
            />
          </div>
          {discountOn ? (
            <Input
              label="Manager authorisation required above (%) discount"
              type="number"
              min={0}
              max={100}
              step={0.01}
              {...billingForm.register("discountManagerThresholdPercent")}
              error={billingForm.formState.errors.discountManagerThresholdPercent?.message}
            />
          ) : null}
          <div className="flex items-center justify-between gap-4">
            <p className="text-body font-medium text-primary">Tip enabled</p>
            <Toggle
              checked={billingForm.watch("tipEnabled")}
              onChange={(n) => {
                billingForm.setValue("tipEnabled", n);
                const attribution = billingForm.getValues("tipAttribution");
                persistPatch(
                  n ? { tipEnabled: true, tipAttribution: attribution } : { tipEnabled: false },
                  "Tip preference saved.",
                );
              }}
              aria-label="Tip enabled"
              disabled={patchSection.isPending}
            />
          </div>
          {tipOn ? (
            <div>
              <p className="mb-2 text-label font-medium text-primary">Tip attribution</p>
              <Segmented
                value={billingForm.watch("tipAttribution")}
                onChange={(t) => {
                  billingForm.setValue("tipAttribution", t);
                  persistPatch({ tipAttribution: t }, "Tip attribution saved.");
                }}
                options={[
                  { value: "pooled", label: "Pooled" },
                  { value: "staff_attributed", label: "Staff Attributed" },
                ]}
              />
            </div>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" loading={patchSection.isPending}>
              Save
            </Button>
          </div>
        </form>
      </SectionCard>

      <SectionCard title="Inventory" defaultOpen={false}>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <p className="text-body font-medium text-primary">Inventory enabled</p>
            <Toggle
              checked={inventoryForm.watch("inventoryEnabled")}
              onChange={(n) => {
                inventoryForm.setValue("inventoryEnabled", n);
                persistPatch({ inventoryEnabled: n }, n ? "Inventory tracking enabled." : "Inventory tracking disabled.");
              }}
              aria-label="Inventory enabled"
              disabled={patchSection.isPending}
            />
          </div>
          {inventoryForm.watch("inventoryEnabled") ? (
            <p className="rounded-lg border border-border bg-surface/60 px-3 py-2 text-body text-muted">
              Enabling inventory tracking will deduct stock automatically when orders are completed.
            </p>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard title="Loyalty" defaultOpen={false}>
        <form
          className="space-y-4"
          onSubmit={loyaltyForm.handleSubmit((v) =>
            patchSection.mutate(
              {
                loyaltyEnabled: v.loyaltyEnabled,
                loyaltyEarnRate: v.loyaltyEarnRate,
                loyaltyRedeemRate: v.loyaltyRedeemRate,
                loyaltyMinRedeem: v.loyaltyMinRedeem,
              },
              {
                onSuccess: () => {
                  invalidatePrefs();
                  emitToast("Loyalty preferences saved.", "info");
                },
                onError: (e) => emitToast(getApiErrorMessage(e), "error"),
              },
            ),
          )}
        >
          <div className="flex items-center justify-between gap-4">
            <p className="text-body font-medium text-primary">Loyalty enabled</p>
            <Toggle
              checked={loyaltyForm.watch("loyaltyEnabled")}
              onChange={(next) => {
                if (!next) {
                  setLoyaltyResetModalOpen(true);
                  return;
                }

                const rest = loyaltyForm.getValues();
                const parsed = loyaltySchema.safeParse({ ...rest, loyaltyEnabled: true });
                if (!parsed.success) {
                  const msg = parsed.error.flatten().fieldErrors.loyaltyEarnRate?.[0]
                    ?? parsed.error.flatten().fieldErrors.loyaltyRedeemRate?.[0]
                    ?? parsed.error.issues[0]?.message
                    ?? "Set earn and redeem rates before enabling loyalty.";
                  emitToast(msg, "error");
                  return;
                }
                loyaltyForm.setValue("loyaltyEnabled", true);
                patchSection.mutate(
                  {
                    loyaltyEnabled: true,
                    loyaltyEarnRate: parsed.data.loyaltyEarnRate,
                    loyaltyRedeemRate: parsed.data.loyaltyRedeemRate,
                    loyaltyMinRedeem: parsed.data.loyaltyMinRedeem,
                  },
                  {
                    onSuccess: () => {
                      invalidatePrefs();
                      emitToast("Loyalty enabled.", "info");
                    },
                    onError: (e) => {
                      loyaltyForm.setValue("loyaltyEnabled", false);
                      emitToast(getApiErrorMessage(e), "error");
                    },
                  },
                );
              }}
              aria-label="Loyalty enabled"
              disabled={patchSection.isPending}
            />
          </div>
          {loyaltyOn ? (
            <div className="space-y-4">
              {loyaltyRatesAutoSaveAsOwner ? (
                <p className="text-label text-muted">Rates save automatically when you leave a field.</p>
              ) : null}
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  label="Points earned per ₹1 spent"
                  type="number"
                  step="0.0001"
                  {...loyaltyEarnReg}
                  onBlur={(e) => {
                    void loyaltyEarnReg.onBlur(e);
                    onLoyaltyRateBlur();
                  }}
                  error={loyaltyForm.formState.errors.loyaltyEarnRate?.message}
                />
                <Input
                  label="₹ value per point redeemed"
                  type="number"
                  step="0.0001"
                  {...loyaltyRedeemReg}
                  onBlur={(e) => {
                    void loyaltyRedeemReg.onBlur(e);
                    onLoyaltyRateBlur();
                  }}
                  error={loyaltyForm.formState.errors.loyaltyRedeemRate?.message}
                />
                <Input
                  label="Minimum points to redeem"
                  type="number"
                  step="0.01"
                  className="md:col-span-2"
                  {...loyaltyMinReg}
                  onBlur={(e) => {
                    void loyaltyMinReg.onBlur(e);
                    onLoyaltyRateBlur();
                  }}
                  error={loyaltyForm.formState.errors.loyaltyMinRedeem?.message}
                />
              </div>
              <LoyaltyTierEditor merchantId={merchantId} enabled={loyaltyOn} />
            </div>
          ) : null}
          {loyaltyOn && !loyaltyRatesAutoSaveAsOwner ? (
            <div className="flex justify-end">
              <Button type="submit" loading={patchSection.isPending}>
                Save rates
              </Button>
            </div>
          ) : null}
        </form>
      </SectionCard>

      <SectionCard title="Reservations" defaultOpen={false}>
        <form
          className="space-y-4"
          onSubmit={reservationsForm.handleSubmit((v) =>
            patchSection.mutate(
              { defaultReservationSlotMinutes: v.defaultReservationSlotMinutes },
              {
                onSuccess: () => {
                  invalidatePrefs();
                  emitToast("Reservation preferences saved.", "info");
                },
                onError: (e) => emitToast(getApiErrorMessage(e), "error"),
              },
            ),
          )}
        >
          <Input
            label="Default reservation duration (minutes)"
            type="number"
            min={5}
            max={1440}
            {...reservationsForm.register("defaultReservationSlotMinutes")}
            error={reservationsForm.formState.errors.defaultReservationSlotMinutes?.message}
          />
          <div className="flex justify-end">
            <Button type="submit" loading={patchSection.isPending}>
              Save
            </Button>
          </div>
        </form>
      </SectionCard>

      {loyaltyResetModalOpen ? (
        <Modal
          open
          title="Disable Loyalty Programme?"
          onClose={() => setLoyaltyResetModalOpen(false)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setLoyaltyResetModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                loading={patchSection.isPending}
                onClick={() => {
                  loyaltyForm.setValue("loyaltyEnabled", false);
                  persistPatch({ loyaltyEnabled: false }, "Loyalty disabled — customer points are being reset.");
                  setLoyaltyResetModalOpen(false);
                }}
              >
                Disable and Reset Points
              </Button>
            </>
          }
        >
          <p className="text-body text-muted">
            All customer loyalty points will be permanently reset to zero. This cannot be undone. Customers will lose
            their current points balance.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
