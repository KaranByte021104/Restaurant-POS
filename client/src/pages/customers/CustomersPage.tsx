import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePreferences } from "../../hooks/usePreferences";
import { Eye, Download, Upload, Plus } from "lucide-react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { DateRangePicker, type DateRangeValue } from "../../components/ui/DateRangePicker";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SlideOver } from "../../components/ui/SlideOver";
import { Avatar } from "../../components/ui/Avatar";
import { Spinner } from "../../components/ui/Spinner";
import { DatePicker } from "../../components/ui/DatePicker";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { downloadFile } from "../../lib/download";
import { formatCurrency } from "../../lib/format";
import { loyaltyTierBadgeStyle, loyaltyTierClass } from "../../constants/loyalty";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useAuthStore } from "../../stores/auth";
import { usePermission } from "../../hooks/usePermission";
import type { CustomerDetailResponse, CustomersListResponse } from "../../types/customers";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const COLS_WITH_LOYALTY = "minmax(140px,1fr) minmax(170px,1.3fr) 120px 120px 140px 120px 72px";
const COLS_WITHOUT_LOYALTY = "minmax(140px,1fr) minmax(170px,1.3fr) 120px 120px 140px 72px";

function ymd(d: Date | null) {
  return d ? d.toISOString().slice(0, 10) : "";
}

export function CustomersPage() {
  const queryClient = useQueryClient();
  const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
  const outletId = useEffectiveOutletId() ?? "";
  const canManage = usePermission("can_manage_customers");
  const { loyaltyEnabled } = usePreferences();

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [tiers, setTiers] = useState<string[]>([]);
  const [range, setRange] = useState<DateRangeValue>({ from: null, to: null });
  const [minSpend, setMinSpend] = useState("");
  const [maxSpend, setMaxSpend] = useState("");
  const [sort, setSort] = useState<"lastSeenAt" | "totalSpend" | "totalOrders" | "createdAt">("lastSeenAt");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);

  const filterCount = (tiers.length ? 1 : 0) + (range.from || range.to ? 1 : 0) + (minSpend ? 1 : 0) + (maxSpend ? 1 : 0);
  const filtersKey = JSON.stringify({
    q: debouncedQ,
    tiers,
    from: ymd(range.from),
    to: ymd(range.to),
    minSpend,
    maxSpend,
    sort,
    page,
  });
  const listQuery = useQuery({
    queryKey: queryKeys.customers(merchantId || "none", filtersKey),
    queryFn: async () => {
      const tier = tiers[0];
      const res = await api.get<CustomersListResponse>("/customers", {
        params: {
          q: debouncedQ || undefined,
          loyaltyTier: tier || undefined,
          includeLoyalty: loyaltyEnabled,
          dateFrom: ymd(range.from) || undefined,
          dateTo: ymd(range.to) || undefined,
          minSpend: minSpend ? Number(minSpend) : undefined,
          maxSpend: maxSpend ? Number(maxSpend) : undefined,
          sort,
          page,
          pageSize: 20,
        },
      });
      return res.data;
    },
    enabled: Boolean(merchantId),
  });

  const detailQuery = useQuery({
    queryKey: openId ? queryKeys.customerDetail(openId) : ["customerDetail", "none"],
    queryFn: async () => (await api.get<CustomerDetailResponse>(`/customers/${openId}`)).data,
    enabled: Boolean(openId),
  });

  const createMutation = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => (await api.post("/customers", payload)).data,
    onSuccess: () => {
      setAddOpen(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers(merchantId || "none", "") });
      emitToast("Customer created.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const exportMutation = useMutation({
    mutationFn: async () =>
      await api.get("/customers/export", {
        params: {
          q: debouncedQ || undefined,
          loyaltyTier: tiers[0] || undefined,
          dateFrom: ymd(range.from) || undefined,
          dateTo: ymd(range.to) || undefined,
          minSpend: minSpend ? Number(minSpend) : undefined,
          maxSpend: maxSpend ? Number(maxSpend) : undefined,
          sort,
        },
        responseType: "blob",
      }),
    onSuccess: (res) => {
      downloadFile(res.data as Blob, `customers-${new Date().toISOString().slice(0, 10)}.csv`);
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!importFile) throw new Error("Please select a CSV file.");
      const fd = new FormData();
      fd.append("file", importFile);
      return (await api.post("/customers/import", fd)).data;
    },
    onSuccess: () => {
      emitToast("Import started.", "info");
      setImportOpen(false);
      setImportFile(null);
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const rows = listQuery.data?.data ?? [];
  const total = listQuery.data?.total ?? 0;
  const canPrev = page > 1;
  const canNext = page * 20 < total;
  const tierOptions = useMemo(() => {
    const set = new Set<string>(tiers);
    for (const row of rows) {
      if (row.loyaltyTier) set.add(row.loyaltyTier);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [rows, tiers]);

  const colTemplate = loyaltyEnabled ? COLS_WITH_LOYALTY : COLS_WITHOUT_LOYALTY;
  const colSpan = loyaltyEnabled ? 7 : 6;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-[240px] flex-1"
          placeholder="Search by Mobile and Name"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Button type="button" variant="secondary" onClick={() => setFiltersOpen((v) => !v)}>
          Filters {filterCount > 0 ? `(${filterCount})` : ""}
        </Button>
        <Button type="button" variant="secondary" className="gap-1" onClick={() => setImportOpen(true)}>
          <Upload className="h-4 w-4" /> Import
        </Button>
        <Button type="button" variant="secondary" className="gap-1" onClick={() => exportMutation.mutate()} loading={exportMutation.isPending}>
          <Download className="h-4 w-4" /> Export
        </Button>
        {canManage ? (
          <Button type="button" className="gap-1" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> Add Customer
          </Button>
        ) : null}
      </div>

      {filtersOpen ? (
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-card p-3 md:grid-cols-2">
          {loyaltyEnabled ? (
            <div>
              <p className="mb-2 text-label text-muted">Loyalty Tier</p>
              <div className="flex flex-wrap gap-2">
                {tierOptions.map((t) => {
                  const on = tiers.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      className={`rounded-md border px-2 py-1 text-label ${on ? "border-accent bg-accent/10 text-primary" : "border-border text-muted"}`}
                      onClick={() => {
                        setTiers((old) => (old.includes(t) ? old.filter((x) => x !== t) : [...old, t]));
                        setPage(1);
                      }}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker value={range} onChange={(v) => { setRange(v); setPage(1); }} />
            <Input className="w-28" placeholder="Min spend" value={minSpend} onChange={(e) => { setMinSpend(e.target.value); setPage(1); }} />
            <Input className="w-28" placeholder="Max spend" value={maxSpend} onChange={(e) => { setMaxSpend(e.target.value); setPage(1); }} />
          </div>
        </div>
      ) : null}

      <div className="rounded-xl border border-border bg-card">
        <Table columnTemplate={colTemplate} className="overflow-visible">
          <TableRow header>
            <TableCell>Mobile</TableCell>
            <TableCell>Customer Name</TableCell>
            <TableCell className="text-right">
              <button type="button" onClick={() => setSort("totalOrders")}>Order Count</button>
            </TableCell>
            <TableCell className="text-right">
              <button type="button" onClick={() => setSort("totalSpend")}>Order Value</button>
            </TableCell>
            <TableCell>
              <button type="button" onClick={() => setSort("lastSeenAt")}>Last Seen</button>
            </TableCell>
            {loyaltyEnabled ? <TableCell>Tier</TableCell> : null}
            <TableCell />
          </TableRow>
          {listQuery.isLoading ? (
            <TableRow><TableCell colSpan={colSpan}><div className="flex justify-center py-8"><Spinner /></div></TableCell></TableRow>
          ) : rows.length === 0 ? (
            <TableRow><TableCell colSpan={colSpan}><p className="py-12 text-center text-muted">No data</p></TableCell></TableRow>
          ) : (
            rows.map((r) => (
              <TableRow key={r.id} onClick={() => setOpenId(r.id)}>
                <TableCell className="tabular-nums">{r.mobile}</TableCell>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-right">{r.totalOrders}</TableCell>
                <TableCell className="text-right">{formatCurrency(r.totalSpend)}</TableCell>
                <TableCell className="text-muted">
                  {r.lastSeenAt ? formatDistanceToNow(parseISO(r.lastSeenAt), { addSuffix: true }) : "—"}
                </TableCell>
                {loyaltyEnabled ? (
                  <TableCell>
                    <span
                      className={`inline-flex rounded px-2 py-0.5 text-label ${loyaltyTierClass(r.loyaltyTier)}`}
                      style={loyaltyTierBadgeStyle(r.loyaltyTierColor)}
                    >
                      {r.loyaltyTier ?? "—"}
                    </span>
                  </TableCell>
                ) : null}
                <TableCell>
                  <button type="button" className="rounded p-1 text-muted hover:bg-surface" onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }}>
                    <Eye className="h-4 w-4" />
                  </button>
                </TableCell>
              </TableRow>
            ))
          )}
        </Table>
      </div>

      <div className="flex items-center justify-between">
        <Button type="button" variant="secondary" size="sm" disabled={!canPrev} onClick={() => setPage((p) => Math.max(1, p - 1))}>Prev</Button>
        <p className="text-label text-muted">Page {page}</p>
        <Button type="button" variant="secondary" size="sm" disabled={!canNext} onClick={() => setPage((p) => p + 1)}>Next</Button>
      </div>

      <CustomerDetailSlideOver
        isOpen={Boolean(openId)}
        onClose={() => setOpenId(null)}
        detail={detailQuery.data ?? null}
        loading={detailQuery.isLoading}
        loyaltyEnabled={loyaltyEnabled}
      />

      <AddCustomerSlideOver
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        onSubmit={(payload) => createMutation.mutate(payload)}
        loading={createMutation.isPending}
      />

      <Modal
        open={importOpen}
        title="Import Customers CSV"
        onClose={() => setImportOpen(false)}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button type="button" loading={importMutation.isPending} onClick={() => importMutation.mutate()}>Upload</Button>
          </>
        }
      >
        <div className="space-y-2">
          <p className="text-body text-muted">CSV columns: name, mobile, email, birthday(DD-MM-YYYY)</p>
          <input type="file" accept=".csv,text/csv" onChange={(e) => setImportFile(e.target.files?.[0] ?? null)} />
        </div>
      </Modal>
    </div>
  );
}

function CustomerDetailSlideOver({
  isOpen,
  onClose,
  detail,
  loading,
  loyaltyEnabled,
}: {
  isOpen: boolean;
  onClose: () => void;
  detail: CustomerDetailResponse | null;
  loading: boolean;
  loyaltyEnabled: boolean;
}) {
  const canAdjust = usePermission("can_manage_customers");
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"orders" | "reservations" | "loyalty">("orders");
  const [adjMode, setAdjMode] = useState<"add" | "deduct">("add");
  const [adjPoints, setAdjPoints] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!detail) throw new Error("Customer not loaded");
      const abs = Math.max(0, Math.floor(Number(adjPoints || 0)));
      if (!abs) throw new Error("Enter points greater than 0.");
      const signed = adjMode === "add" ? abs : -abs;
      return (await api.post(`/customers/${detail.id}/loyalty/adjust`, { points: signed, reason: adjReason })).data;
    },
    onSuccess: () => {
      if (!detail) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.customerDetail(detail.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers(useAuthStore.getState().user?.merchant_id ?? "none", "") });
      emitToast("Points adjusted.", "info");
      setAdjPoints("");
      setAdjReason("");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });
  useEffect(() => {
    if (!loyaltyEnabled && tab === "loyalty") {
      setTab("orders");
    }
  }, [loyaltyEnabled, tab]);

  const progress = useMemo(() => {
    if (!detail || !loyaltyEnabled) return null;
    const percent = Math.max(0, Math.min(100, Number(detail.tierProgressPercent ?? 0)));
    const note = detail.nextTier
      ? `Rs ${Number(detail.spendToNextTier ?? 0).toLocaleString("en-IN")} more to reach ${detail.nextTier.tierName}`
      : "Maximum tier reached.";
    return { percent, note };
  }, [detail, loyaltyEnabled]);

  return (
    <SlideOver isOpen={isOpen} onClose={onClose} title="Customer profile" className="max-w-5xl">
      {loading || !detail ? (
        <div className="flex justify-center py-12"><Spinner /></div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar name={detail.name} />
            <div>
              <h3 className="text-title font-semibold text-primary">{detail.name}</h3>
              <p className="text-body text-muted">{detail.mobile}{detail.email ? ` · ${detail.email}` : ""}</p>
            </div>
            {loyaltyEnabled && detail.loyaltyTier ? (
              <span
                className={`ml-auto rounded px-2 py-1 text-label ${loyaltyTierClass(detail.loyaltyTier)}`}
                style={loyaltyTierBadgeStyle(detail.currentTier?.colorHex)}
              >
                {detail.loyaltyTier}
              </span>
            ) : null}
          </div>
          {loyaltyEnabled ? (
            <div>
              <div className="h-2 w-full rounded bg-surface">
                <div className="h-2 rounded bg-accent" style={{ width: `${progress?.percent ?? 0}%` }} />
              </div>
              <p className="mt-1 text-label text-muted">{progress?.note}</p>
            </div>
          ) : null}
          <div className={`grid grid-cols-2 gap-2 ${loyaltyEnabled ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
            <Metric label="Total Orders" value={String(detail.totalOrders)} />
            <Metric label="Total Spend" value={formatCurrency(detail.totalSpend)} />
            <Metric label="Avg Order Value" value={formatCurrency(detail.averageOrderValue)} />
            {loyaltyEnabled ? <Metric label="Loyalty Points" value={String(detail.loyaltyPoints ?? 0)} /> : null}
          </div>
          <div className="flex gap-2">
            {(["orders", "reservations", ...(loyaltyEnabled ? (["loyalty"] as const) : ([] as const))] as const).map((t) => (
              <Button key={t} type="button" size="sm" variant={tab === t ? "primary" : "secondary"} onClick={() => setTab(t)}>
                {t === "orders" ? "Order History" : t === "reservations" ? "Reservation History" : "Loyalty History"}
              </Button>
            ))}
          </div>
          {tab === "orders" ? (
            <div className="space-y-2">
              {detail.recentOrders.map((o) => (
                <div key={o.id} className="rounded border border-border p-2 text-body">
                  #{o.orderNo} · {formatCurrency(o.grandTotal)} · {o.status}
                </div>
              ))}
            </div>
          ) : null}
          {tab === "reservations" ? (
            <div className="space-y-2">
              {detail.recentReservations.map((r) => (
                <div key={r.id} className="rounded border border-border p-2 text-body">
                  {r.reservationDate} {r.reservationTime} · {r.partySize} pax · {r.status}
                </div>
              ))}
            </div>
          ) : null}
          {loyaltyEnabled && tab === "loyalty" ? (
            <div className="space-y-2">
              {(detail.loyaltyTransactions ?? []).map((t) => (
                <div key={t.id} className="rounded border border-border p-2 text-body">
                  <span className="mr-2 font-semibold">{t.transactionType}</span>
                  <span className={t.points >= 0 ? "text-success" : "text-danger"}>{t.points > 0 ? `+${t.points}` : t.points}</span>
                  <span className="ml-2 text-muted">{t.description}</span>
                </div>
              ))}
              {canAdjust ? (
                <div className="mt-3 space-y-2 rounded border border-border p-3">
                  <p className="text-label font-semibold text-primary">Adjust points</p>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant={adjMode === "add" ? "primary" : "secondary"} onClick={() => setAdjMode("add")}>Add</Button>
                    <Button type="button" size="sm" variant={adjMode === "deduct" ? "primary" : "secondary"} onClick={() => setAdjMode("deduct")}>Deduct</Button>
                  </div>
                  <Input
                    label={adjMode === "add" ? "Points to add" : "Points to deduct"}
                    value={adjPoints}
                    onChange={(e) => setAdjPoints(e.target.value.replace(/\D/g, ""))}
                    placeholder="Enter points"
                  />
                  <Input label="Reason" value={adjReason} onChange={(e) => setAdjReason(e.target.value)} />
                  <Button type="button" size="sm" loading={adjustMutation.isPending} onClick={() => adjustMutation.mutate()}>Submit</Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </SlideOver>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border bg-card p-2">
      <p className="text-label text-muted">{label}</p>
      <p className="text-heading font-semibold text-primary">{value}</p>
    </div>
  );
}

function AddCustomerSlideOver({
  isOpen,
  onClose,
  onSubmit,
  loading,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
  loading: boolean;
}) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [birthday, setBirthday] = useState<Date | null>(null);
  const [anniversary, setAnniversary] = useState<Date | null>(null);
  const [address, setAddress] = useState("");
  return (
    <SlideOver isOpen={isOpen} onClose={onClose} title="Add customer">
      <div className="space-y-3">
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Mobile" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} />
        <Input label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <div>
          <p className="mb-1 text-label text-muted">Birthday</p>
          <DatePicker value={birthday} onChange={setBirthday} />
        </div>
        <div>
          <p className="mb-1 text-label text-muted">Anniversary</p>
          <DatePicker value={anniversary} onChange={setAnniversary} />
        </div>
        <label className="block">
          <span className="text-label text-muted">Address</span>
          <textarea className="mt-1 min-h-[5rem] w-full rounded-lg border border-border bg-card px-3 py-2" value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            loading={loading}
            onClick={() => {
              if (!/^[6-9]\d{9}$/.test(mobile)) {
                emitToast("Enter valid 10-digit mobile number.");
                return;
              }
              onSubmit({
                name: name.trim(),
                mobile,
                email: email.trim() || null,
                birthday: ymd(birthday) || null,
                anniversary: ymd(anniversary) || null,
                address: address.trim() || null,
              });
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </SlideOver>
  );
}
