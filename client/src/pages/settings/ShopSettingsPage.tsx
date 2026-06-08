import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Spinner } from "../../components/ui/Spinner";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { getApiOrigin } from "../../lib/apiRoot";
import { queryKeys } from "../../lib/queryKeys";
import { checkPasswordStrength } from "../../lib/passwordStrength";
import { emitToast } from "../../lib/toastBus";
import { useAuthStore } from "../../stores/auth";

const BUSINESS_TYPES = ["Restaurant", "Cafe", "Bar", "Cloud kitchen", "Retail", "Other"] as const;

type ShopSettingsDto = {
  businessName: string;
  tradeName: string | null;
  email: string;
  phone: string | null;
  gstin: string | null;
  pan: string | null;
  logoUrl: string | null;
  businessType: string | null;
  preferredLanguage: string;
  outletName: string;
  address: string | null;
  addressLine1: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  managerName: string | null;
  outletPhone: string | null;
  currency: string;
  timezone: string;
  outletGstin: string | null;
};

type AccountDto = {
  planTier: string;
  createdAt: string;
  totalOutlets: number;
  totalStaff: number;
  billingContactEmail: string;
};

const basicSchema = z.object({
  businessName: z.string().min(1, "Required"),
  tradeName: z.string().optional(),
  businessType: z.string().optional(),
  phone: z.string().min(8).max(20).optional().or(z.literal("")),
  gstin: z.string().max(20).optional().or(z.literal("")),
  pan: z.string().max(20).optional().or(z.literal("")),
  outletName: z.string().min(1, "Required"),
  outletPhone: z.string().max(20).optional().or(z.literal("")),
  timezone: z.string().min(2),
  addressLine1: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  managerName: z.string().max(120).optional().or(z.literal("")),
});

type BasicForm = z.infer<typeof basicSchema>;

const changeEmailSchema = z.object({
  currentPassword: z.string().min(1, "Required"),
  newEmail: z.string().email("Valid email required"),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Required"),
    newPassword: z.string().min(8, "At least 8 characters"),
    confirmPassword: z.string().min(1, "Required"),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

function timeZoneOptions(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["Asia/Kolkata", "UTC", "America/New_York", "Europe/London"];
  }
}

function resolveLogoUrl(logoUrl: string | null): string | null {
  if (!logoUrl) return null;
  if (logoUrl.startsWith("http")) return logoUrl;
  const origin = getApiOrigin();
  return `${origin}${logoUrl}`;
}

export function ShopSettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const merchantId = user?.merchant_id ?? "";
  const isOwner = user?.role === "owner";
  const [tab, setTab] = useState<"basic" | "account">("basic");
  const [outletOpen, setOutletOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoOverride, setLogoOverride] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const tzList = useMemo(() => timeZoneOptions(), []);

  const shopQuery = useQuery({
    queryKey: queryKeys.settings.shop.detail(merchantId),
    queryFn: async () => {
      const res = await api.get<ShopSettingsDto>("/settings/shop");
      return res.data;
    },
    enabled: Boolean(merchantId),
  });

  const accountQuery = useQuery({
    queryKey: ["settings", "account", merchantId] as const,
    queryFn: async () => {
      const res = await api.get<AccountDto>("/settings/account");
      return res.data;
    },
    enabled: Boolean(merchantId && isOwner && tab === "account"),
  });

  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);
  const [desktopApiUrl, setDesktopApiUrl] = useState<string>("");

  useEffect(() => {
    if (typeof window === "undefined" || !window.electron) return;
    void window.electron.getAppVersion().then((v) => setDesktopVersion(v));
    void window.electron.getApiUrl().then((url) => {
      const normalized = (url ?? "").trim();
      if (normalized) {
        localStorage.setItem("pos:api-url", normalized);
      }
      setDesktopApiUrl(localStorage.getItem("pos:api-url") ?? normalized);
    });
  }, []);

  const basicForm = useForm<BasicForm>({
    resolver: zodResolver(basicSchema),
    values: shopQuery.data
      ? {
          businessName: shopQuery.data.businessName,
          tradeName: shopQuery.data.tradeName ?? "",
          businessType: shopQuery.data.businessType ?? "",
          phone: shopQuery.data.phone ?? "",
          gstin: shopQuery.data.gstin ?? "",
          pan: shopQuery.data.pan ?? "",
          outletName: shopQuery.data.outletName,
          outletPhone: shopQuery.data.outletPhone ?? "",
          timezone: shopQuery.data.timezone,
          addressLine1: shopQuery.data.addressLine1 ?? "",
          city: shopQuery.data.city ?? "",
          state: shopQuery.data.state ?? "",
          postalCode: shopQuery.data.postalCode ?? "",
          managerName: shopQuery.data.managerName ?? "",
        }
      : undefined,
  });

  const patchShop = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await api.patch<ShopSettingsDto>("/settings/shop", body);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.shop.all });
      emitToast("Shop settings saved.", "info");
    },
  });

  const emailForm = useForm<z.infer<typeof changeEmailSchema>>({
    resolver: zodResolver(changeEmailSchema),
    defaultValues: { currentPassword: "", newEmail: "" },
  });

  const passwordForm = useForm<z.infer<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const patchAccount = useMutation({
    mutationFn: async (body: { currentPassword: string; newEmail?: string; newPassword?: string }) => {
      await api.patch("/settings/account", body);
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["settings", "account", merchantId] });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.shop.all });
      emitToast(vars.newEmail ? "Email updated." : "Password updated.", "info");
      if (vars.newEmail) {
        emailForm.reset({ currentPassword: "", newEmail: "" });
        setEmailOpen(false);
      } else {
        passwordForm.reset({ currentPassword: "", newPassword: "", confirmPassword: "" });
        setPasswordOpen(false);
      }
    },
  });

  const newPwd = passwordForm.watch("newPassword");
  const strength = useMemo(() => checkPasswordStrength(newPwd ?? ""), [newPwd]);

  const onLogoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isOwner) return;
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post<{ logoUrl: string }>("/settings/shop/logo", fd);
      setLogoOverride(resolveLogoUrl(res.data.logoUrl));
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.shop.all });
      emitToast("Logo updated.", "info");
    } catch (err) {
      emitToast(getApiErrorMessage(err), "error");
    } finally {
      setUploadingLogo(false);
    }
  };

  const displayLogo =
    logoOverride ?? resolveLogoUrl(shopQuery.data?.logoUrl ?? null) ?? null;
  const displayName = shopQuery.data?.businessName ?? "Shop";

  return (
    <div className="space-y-6">
      <h1 className="text-title font-semibold text-primary">Shop</h1>

      <div className="flex gap-2 border-b border-border pb-2">
        <button
          type="button"
          className={`rounded-md px-3 py-1.5 text-body ${
            tab === "basic" ? "bg-surface font-medium text-accent" : "text-muted hover:text-primary"
          }`}
          onClick={() => setTab("basic")}
        >
          Basic Details
        </button>
        {isOwner ? (
          <button
            type="button"
            className={`rounded-md px-3 py-1.5 text-body ${
              tab === "account" ? "bg-surface font-medium text-accent" : "text-muted hover:text-primary"
            }`}
            onClick={() => setTab("account")}
          >
            Account Details
          </button>
        ) : null}
      </div>

      {tab === "basic" ? (
        shopQuery.isLoading ? (
          <p className="text-body text-muted">Loading…</p>
        ) : shopQuery.isError ? (
          <p className="text-body text-danger">{getApiErrorMessage(shopQuery.error)}</p>
        ) : (
          <form
            className="space-y-8"
            onSubmit={basicForm.handleSubmit((v) => {
              const body: Record<string, unknown> = {
                businessName: v.businessName.trim(),
                tradeName: v.tradeName?.trim() || null,
                businessType: v.businessType?.trim() || null,
                outletName: v.outletName.trim(),
                outletPhone: v.outletPhone?.trim() || null,
                timezone: v.timezone,
                addressLine1: v.addressLine1?.trim() || null,
                city: v.city?.trim() || null,
                state: v.state?.trim() || null,
                postalCode: v.postalCode?.trim() || null,
                managerName: v.managerName?.trim() || null,
              };
              const phone = v.phone?.trim();
              if (phone) body.phone = phone;
              const gstin = v.gstin?.trim();
              if (gstin) body.gstin = gstin;
              else body.gstin = null;
              const pan = v.pan?.trim();
              if (pan) body.pan = pan;
              else body.pan = null;
              patchShop.mutate(body);
            })}
          >
            <div className="flex flex-col items-center gap-2 sm:flex-row sm:items-start sm:gap-8">
              <div className="relative">
                <div className="relative">
                  <Avatar
                    name={displayName}
                    imageUrl={displayLogo}
                    className="h-24 w-24 text-lg"
                  />
                  {uploadingLogo ? (
                    <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                      <Spinner className="h-8 w-8 text-white" />
                    </div>
                  ) : null}
                </div>
                {isOwner ? (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={onLogoPick}
                    />
                    <button
                      type="button"
                      aria-label="Upload logo"
                      className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card shadow-sm hover:bg-surface"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Pencil className="h-3.5 w-3.5 text-muted" />
                    </button>
                  </>
                ) : null}
              </div>
              <div className="text-center sm:pt-2 sm:text-left">
                <p className="text-heading font-semibold text-primary">{displayName}</p>
                <p className="text-body text-muted">
                  {shopQuery.data?.businessType?.trim() || "Business type not set"}
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Shop Name" {...basicForm.register("businessName")} error={basicForm.formState.errors.businessName?.message} />
              <Input label="Trade Name" {...basicForm.register("tradeName")} error={basicForm.formState.errors.tradeName?.message} />
              <Select
                label="Business Type"
                {...basicForm.register("businessType")}
                error={basicForm.formState.errors.businessType?.message}
              >
                <option value="">Select…</option>
                {BUSINESS_TYPES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
              <Input label="Currency Symbol" value={shopQuery.data?.currency ?? ""} readOnly disabled hint="Locked — contact support to change currency." />
              <Select
                label="Timezone"
                className="md:col-span-2"
                {...basicForm.register("timezone")}
                error={basicForm.formState.errors.timezone?.message}
              >
                {tzList.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-3">
              <p className="text-label font-medium text-primary">Address</p>
              <Input label="Address Line 1" {...basicForm.register("addressLine1")} />
              <div className="grid gap-4 md:grid-cols-3">
                <Input label="City" {...basicForm.register("city")} />
                <Input label="State" {...basicForm.register("state")} />
                <Input label="Pincode" {...basicForm.register("postalCode")} />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Input label="GST Number" {...basicForm.register("gstin")} />
              <Input label="PAN Number" {...basicForm.register("pan")} />
              <Input label="Phone" className="md:col-span-2" {...basicForm.register("phone")} />
            </div>

            <div className="rounded-xl border border-border bg-surface/40">
              <button
                type="button"
                className="flex w-full items-center gap-2 px-4 py-3 text-left text-body font-medium text-primary"
                onClick={() => setOutletOpen((o) => !o)}
              >
                {outletOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                Outlet Settings
              </button>
              {outletOpen ? (
                <div className="space-y-4 border-t border-border px-4 py-4">
                  <Input label="Outlet Name" {...basicForm.register("outletName")} error={basicForm.formState.errors.outletName?.message} />
                  <Input label="Outlet Phone" {...basicForm.register("outletPhone")} />
                  <Input label="Manager Name" {...basicForm.register("managerName")} />
                </div>
              ) : null}
            </div>

            <div className="flex justify-end">
              <Button type="submit" loading={patchShop.isPending}>
                Save Changes
              </Button>
            </div>
            {patchShop.isError ? (
              <p className="text-label text-danger">{getApiErrorMessage(patchShop.error)}</p>
            ) : null}
          </form>
        )
      ) : (
        <div className="space-y-6">
          {accountQuery.isLoading ? (
            <p className="text-body text-muted">Loading account…</p>
          ) : accountQuery.isError ? (
            <p className="text-body text-danger">{getApiErrorMessage(accountQuery.error)}</p>
          ) : accountQuery.data ? (
            <>
              <dl className="grid gap-3 text-body sm:grid-cols-2">
                <div>
                  <dt className="text-muted">Account email</dt>
                  <dd className="font-medium text-primary">{accountQuery.data.billingContactEmail}</dd>
                </div>
                <div>
                  <dt className="text-muted">Plan</dt>
                  <dd className="font-medium text-primary">{accountQuery.data.planTier}</dd>
                </div>
                <div>
                  <dt className="text-muted">Created</dt>
                  <dd className="font-medium text-primary">
                    {new Date(accountQuery.data.createdAt).toLocaleDateString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Outlets</dt>
                  <dd className="font-medium text-primary">{accountQuery.data.totalOutlets}</dd>
                </div>
                <div>
                  <dt className="text-muted">Staff</dt>
                  <dd className="font-medium text-primary">{accountQuery.data.totalStaff}</dd>
                </div>
              </dl>

              {typeof window !== "undefined" && window.electron?.getAppVersion ? (
                <div className="rounded-xl border border-border bg-surface/40 p-4">
                  <p className="text-label font-semibold uppercase tracking-wide text-muted">Application</p>
                  <dl className="mt-3 grid gap-2 text-body sm:grid-cols-2">
                    <div>
                      <dt className="text-muted">App version</dt>
                      <dd className="font-medium text-primary">{desktopVersion ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Server URL</dt>
                      <dd className="break-all font-medium text-primary">{desktopApiUrl || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Platform</dt>
                      <dd className="font-medium text-primary">{window.electron.platform}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    className="mt-3 text-body font-medium text-accent underline-offset-2 hover:underline"
                    onClick={async () => {
                      await window.electron?.saveApiUrl("");
                      localStorage.removeItem("pos:api-url");
                      void navigate("/setup");
                    }}
                  >
                    Change Server URL
                  </button>
                </div>
              ) : null}

              <div className="rounded-xl border border-border">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-4 py-3 text-left text-body font-medium"
                  onClick={() => setEmailOpen((o) => !o)}
                >
                  {emailOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  Change Email
                </button>
                {emailOpen ? (
                  <form
                    className="space-y-3 border-t border-border px-4 py-4"
                    onSubmit={emailForm.handleSubmit((v) =>
                      patchAccount.mutate({
                        currentPassword: v.currentPassword,
                        newEmail: v.newEmail.trim().toLowerCase(),
                      }),
                    )}
                  >
                    <Input
                      label="Current Password"
                      type="password"
                      autoComplete="current-password"
                      {...emailForm.register("currentPassword")}
                      error={emailForm.formState.errors.currentPassword?.message}
                    />
                    <Input
                      label="New Email"
                      type="email"
                      {...emailForm.register("newEmail")}
                      error={emailForm.formState.errors.newEmail?.message}
                    />
                    <Button type="submit" loading={patchAccount.isPending}>
                      Confirm
                    </Button>
                    {patchAccount.isError ? (
                      <p className="text-label text-danger">{getApiErrorMessage(patchAccount.error)}</p>
                    ) : null}
                  </form>
                ) : null}
              </div>

              <div className="rounded-xl border border-border">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-4 py-3 text-left text-body font-medium"
                  onClick={() => setPasswordOpen((o) => !o)}
                >
                  {passwordOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  Change Password
                </button>
                {passwordOpen ? (
                  <form
                    className="space-y-3 border-t border-border px-4 py-4"
                    onSubmit={passwordForm.handleSubmit((v) =>
                      patchAccount.mutate({
                        currentPassword: v.currentPassword,
                        newPassword: v.newPassword,
                      }),
                    )}
                  >
                    <Input
                      label="Current Password"
                      type="password"
                      autoComplete="current-password"
                      {...passwordForm.register("currentPassword")}
                      error={passwordForm.formState.errors.currentPassword?.message}
                    />
                    <Input
                      label="New Password"
                      type="password"
                      autoComplete="new-password"
                      {...passwordForm.register("newPassword")}
                      error={passwordForm.formState.errors.newPassword?.message}
                    />
                    {newPwd ? (
                      <div className="space-y-1">
                        <div className="flex h-1.5 overflow-hidden rounded-full bg-border">
                          {([0, 1, 2, 3] as const).map((i) => (
                            <div
                              key={i}
                              className={`h-full flex-1 border-r border-card last:border-0 ${
                                strength.score > i
                                  ? strength.score <= 1
                                    ? "bg-red-500"
                                    : strength.score === 2
                                      ? "bg-amber-500"
                                      : strength.score === 3
                                        ? "bg-lime-500"
                                        : "bg-emerald-500"
                                  : "bg-transparent"
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-label text-muted">
                          Strength: <span className="text-primary">{strength.label}</span>
                        </p>
                      </div>
                    ) : null}
                    <Input
                      label="Confirm New Password"
                      type="password"
                      autoComplete="new-password"
                      {...passwordForm.register("confirmPassword")}
                      error={passwordForm.formState.errors.confirmPassword?.message}
                    />
                    <Button type="submit" loading={patchAccount.isPending}>
                      Confirm
                    </Button>
                    {patchAccount.isError ? (
                      <p className="text-label text-danger">{getApiErrorMessage(patchAccount.error)}</p>
                    ) : null}
                  </form>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
