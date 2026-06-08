import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DateRangePicker, type DateRangeValue } from "../../components/ui/DateRangePicker";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { useAuthStore } from "../../stores/auth";
import type { PettyCashListResponse, PettyCashRow } from "../../types/inventory";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

const COLS = "minmax(120px,1fr) minmax(100px,0.9fr) minmax(140px,1.4fr) minmax(88px,0.8fr) minmax(100px,1fr) minmax(100px,1fr)";

const logSchema = z.object({
  amount: z.coerce.number(),
  category: z.string().min(1, "Category is required"),
  description: z.string().min(1, "Description is required"),
  receiptReference: z.string().optional(),
});

type LogValues = z.infer<typeof logSchema>;

function filtersKey(category: string, from: string | undefined, to: string | undefined, page: number) {
  return JSON.stringify({ category, from, to, page });
}

function pettyDateParams(range: DateRangeValue): { dateFrom?: string; dateTo?: string } {
  return {
    ...(range.from ? { dateFrom: startOfDay(range.from).toISOString() } : {}),
    ...(range.to ? { dateTo: endOfDay(range.to).toISOString() } : {}),
  };
}

async function fetchAllPettyCashPages(
  outletId: string,
  params: { category?: string; dateFrom?: string; dateTo?: string },
): Promise<PettyCashRow[]> {
  const all: PettyCashRow[] = [];
  let page = 1;
  const pageSize = 100;
  let total = Infinity;
  while (all.length < total) {
    const res = await api.get<PettyCashListResponse>("/inventory/petty-cash", {
      params: { ...params, page, pageSize },
    });
    all.push(...res.data.items);
    total = res.data.total;
    if (res.data.items.length === 0) break;
    page += 1;
    if (page > 50) break;
  }
  return all;
}

export function InventoryPettyCashPage() {
  const outletId = useEffectiveOutletId();
  const merchantId = useAuthStore((s) => s.user?.merchant_id);
  const queryClient = useQueryClient();
  const [customCategory, setCustomCategory] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [dateRange, setDateRange] = useState<DateRangeValue>({ from: null, to: null });
  const [page, setPage] = useState(1);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryRef = useRef<HTMLDivElement>(null);
  const dateParams = useMemo(() => pettyDateParams(dateRange), [dateRange]);

  useEffect(() => {
    if (!categoryOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!categoryRef.current?.contains(e.target as Node)) setCategoryOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [categoryOpen]);

  const fk = useMemo(
    () =>
      outletId
        ? filtersKey(
            categoryFilter,
            dateParams.dateFrom,
            dateParams.dateTo,
            page,
          )
        : "none",
    [outletId, categoryFilter, dateParams.dateFrom, dateParams.dateTo, page],
  );

  const sumFk = useMemo(
    () =>
      outletId
        ? `${filtersKey(categoryFilter, dateParams.dateFrom, dateParams.dateTo, 0)}|sum`
        : "none",
    [outletId, categoryFilter, dateParams.dateFrom, dateParams.dateTo],
  );

  const categoriesQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.pettyCashCategories(outletId) : ["petty", "cat", "none"],
    queryFn: async () => {
      const res = await api.get<{ categories: string[] }>("/inventory/petty-cash/categories");
      return res.data.categories;
    },
    enabled: Boolean(outletId),
  });

  const listQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.pettyCash(outletId, fk) : ["petty", "none"],
    queryFn: async () => {
      const res = await api.get<PettyCashListResponse>("/inventory/petty-cash", {
        params: {
          page,
          pageSize: 50,
          ...(categoryFilter ? { category: categoryFilter } : {}),
          ...dateParams,
        },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const fullSumQuery = useQuery({
    queryKey: outletId ? queryKeys.inventory.pettyCash(outletId, sumFk) : ["petty", "sum", "none"],
    queryFn: async () => {
      if (!outletId) return [];
      return fetchAllPettyCashPages(outletId, { ...(categoryFilter ? { category: categoryFilter } : {}), ...dateParams });
    },
    enabled: Boolean(outletId),
  });

  const periodTotal = useMemo(
    () => (fullSumQuery.data ?? []).reduce((s, r) => s + r.amount, 0),
    [fullSumQuery.data],
  );

  const form = useForm<LogValues>({
    resolver: zodResolver(logSchema),
    defaultValues: { amount: 0, category: "", description: "", receiptReference: "" },
  });

  const logMutation = useMutation({
    mutationFn: async (body: LogValues) => {
      await api.post("/inventory/petty-cash", {
        amount: body.amount,
        category: body.category.trim(),
        description: body.description.trim(),
        receiptReference: body.receiptReference?.trim() || null,
      });
    },
    onSuccess: () => {
      if (outletId) {
        void queryClient.invalidateQueries({
          predicate: (q) => q.queryKey[0] === "inventory" && q.queryKey[1] === "pettyCash" && q.queryKey[2] === outletId,
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.pettyCashCategories(outletId) });
      }
      if (merchantId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardOverview(merchantId) });
        void queryClient.invalidateQueries({ queryKey: ["dashboard", "summary", merchantId], exact: false });
      }
      emitToast("Expense recorded", "info");
      form.reset({ amount: 0, category: "", description: "", receiptReference: "" });
      setCustomCategory("");
    },
  });

  const exportCsv = async () => {
    if (!outletId) return;
    const res = await api.get<Blob>("/inventory/petty-cash", {
      params: {
        export: "csv",
        ...(categoryFilter ? { category: categoryFilter } : {}),
        ...dateParams,
      },
      responseType: "blob",
    });
    downloadFile(res.data, "petty-cash.csv");
  };

  const data = listQuery.data;
  const selectedCategory = form.watch("category") ?? "";
  const isAddingCategory = selectedCategory === "__add_new__";

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-3 text-body font-semibold text-primary">Log petty cash</h2>
        <form
          className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start"
          onSubmit={form.handleSubmit((v) => {
            const wantsNewCategory = v.category === "__add_new__";
            const resolvedCategory = wantsNewCategory ? customCategory.trim() : v.category.trim();
            if (!resolvedCategory) {
              form.setError("category", { type: "manual", message: "Category is required" });
              return;
            }
            logMutation.mutate({
              ...v,
              category: resolvedCategory,
            });
          })}
        >
          <div className="flex min-w-[8rem] flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-muted">Amount</span>
            <div className="flex h-9 items-center rounded-lg border border-border bg-surface px-2">
              <span className="text-muted">₹</span>
              <input
                type="number"
                step="0.01"
                className="min-w-0 flex-1 border-0 bg-transparent px-1 text-body outline-none"
                {...form.register("amount")}
              />
            </div>
            {form.formState.errors.amount ? (
              <span className="text-body text-danger">{form.formState.errors.amount.message}</span>
            ) : null}
          </div>
          <label className={cn("flex min-w-[10rem] flex-1 flex-col gap-1", isAddingCategory && "lg:flex-[1.35]")}>
            <span className="text-label uppercase tracking-wide text-muted">Category</span>
            <div className="flex items-start gap-2">
              <select
                className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-body"
                value={selectedCategory}
                onChange={(e) => {
                  const next = e.target.value;
                  form.setValue("category", next, { shouldValidate: true });
                  if (next !== "__add_new__") setCustomCategory("");
                }}
              >
                <option value="">Select category…</option>
                <option value="__add_new__">+ Add new category</option>
                {(categoriesQuery.data ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {isAddingCategory ? (
                <Input
                  className="w-[12rem] shrink-0"
                  placeholder="New category"
                  value={customCategory}
                  onChange={(e) => {
                    setCustomCategory(e.target.value);
                    if (e.target.value.trim()) form.clearErrors("category");
                  }}
                />
              ) : null}
            </div>
            <span className="min-h-[1.25rem] text-body text-danger">
              {form.formState.errors.category?.message ?? ""}
            </span>
          </label>
          <Input
            className={cn("min-w-[12rem] flex-[2]", isAddingCategory && "lg:flex-[1.6]")}
            label="Description"
            {...form.register("description")}
            error={form.formState.errors.description?.message}
          />
          <Input
            className={cn("min-w-[10rem]", isAddingCategory && "lg:min-w-[9rem]")}
            label="Receipt ref. (optional)"
            {...form.register("receiptReference")}
          />
          <div className="flex min-w-[10rem] flex-col gap-1">
            <span className="text-label uppercase tracking-wide text-transparent select-none">Action</span>
            <Button type="submit" size="md" loading={logMutation.isPending}>
              Record expense
            </Button>
          </div>
        </form>
        {logMutation.isError ? <p className="mt-2 text-body text-danger">{getApiErrorMessage(logMutation.error)}</p> : null}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-body font-semibold text-primary">Ledger</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative" ref={categoryRef}>
              <button
                type="button"
                className="inline-flex h-9 min-w-[10rem] items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 text-body text-primary"
                onClick={() => setCategoryOpen((o) => !o)}
                aria-expanded={categoryOpen}
              >
                <span className="truncate">{categoryFilter || "All categories"}</span>
                <ChevronDown className="h-4 w-4 text-muted" strokeWidth={1.75} />
              </button>
              {categoryOpen ? (
                <div className="absolute right-0 top-full z-[220] mt-1 max-h-64 min-w-[10rem] overflow-y-auto rounded-lg border border-border bg-card py-1 shadow-lg">
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left text-body text-primary hover:bg-surface"
                    onClick={() => {
                      setCategoryFilter("");
                      setPage(1);
                      setCategoryOpen(false);
                    }}
                  >
                    All categories
                  </button>
                  {(categoriesQuery.data ?? []).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="block w-full px-3 py-2 text-left text-body text-primary hover:bg-surface"
                      onClick={() => {
                        setCategoryFilter(c);
                        setPage(1);
                        setCategoryOpen(false);
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <DateRangePicker value={dateRange} onChange={(v) => { setDateRange(v); setPage(1); }} />
            <Button type="button" variant="secondary" size="sm" onClick={() => void exportCsv()}>
              Export CSV
            </Button>
          </div>
        </div>

        {listQuery.isLoading ? (
          <Spinner />
        ) : listQuery.isError ? (
          <p className="text-body text-danger">{getApiErrorMessage(listQuery.error)}</p>
        ) : (
          <>
            <Table columnTemplate={COLS}>
              <TableRow header>
                <TableCell>Date / time</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Description</TableCell>
                <TableCell className="text-right">Amount</TableCell>
                <TableCell>Recorded by</TableCell>
                <TableCell>Reference</TableCell>
              </TableRow>
              {(data?.items?.length ?? 0) === 0 ? (
                <TableRow>
                  <TableCell className="py-8 text-center text-muted" style={{ gridColumn: "1 / -1" }}>
                    No entries in this range.
                  </TableCell>
                </TableRow>
              ) : (
                data!.items.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-muted">{format(parseISO(r.recordedAt), "dd MMM yyyy HH:mm")}</TableCell>
                    <TableCell>
                      <Badge variant="neutral">{r.category}</Badge>
                    </TableCell>
                    <TableCell>{r.description}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(r.amount)}</TableCell>
                    <TableCell className="text-muted">{r.paidByName ?? "—"}</TableCell>
                    <TableCell className="text-muted">{r.receiptReference ?? "—"}</TableCell>
                  </TableRow>
                ))
              )}
            </Table>
            <p className="mt-3 text-body text-muted">
              Total for selected period: <span className="font-medium text-primary">{formatCurrency(periodTotal)}</span>
              {fullSumQuery.isFetching ? <span className="ml-2 text-label">(calculating…)</span> : null}
            </p>
            {data && data.total > data.pageSize ? (
              <div className="mt-2 flex justify-center gap-2">
                <Button type="button" variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span className="self-center text-body text-muted">
                  Page {page} of {Math.ceil(data.total / data.pageSize)}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page * data.pageSize >= data.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
