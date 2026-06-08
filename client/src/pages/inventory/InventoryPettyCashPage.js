import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DateRangePicker } from "../../components/ui/DateRangePicker";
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
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(120px,1fr) minmax(100px,0.9fr) minmax(140px,1.4fr) minmax(88px,0.8fr) minmax(100px,1fr) minmax(100px,1fr)";
const logSchema = z.object({
    amount: z.coerce.number(),
    category: z.string().min(1, "Category is required"),
    description: z.string().min(1, "Description is required"),
    receiptReference: z.string().optional(),
});
function filtersKey(category, from, to, page) {
    return JSON.stringify({ category, from, to, page });
}
function pettyDateParams(range) {
    return {
        ...(range.from ? { dateFrom: startOfDay(range.from).toISOString() } : {}),
        ...(range.to ? { dateTo: endOfDay(range.to).toISOString() } : {}),
    };
}
async function fetchAllPettyCashPages(outletId, params) {
    const all = [];
    let page = 1;
    const pageSize = 100;
    let total = Infinity;
    while (all.length < total) {
        const res = await api.get("/inventory/petty-cash", {
            params: { ...params, page, pageSize },
        });
        all.push(...res.data.items);
        total = res.data.total;
        if (res.data.items.length === 0)
            break;
        page += 1;
        if (page > 50)
            break;
    }
    return all;
}
export function InventoryPettyCashPage() {
    const outletId = useEffectiveOutletId();
    const merchantId = useAuthStore((s) => s.user?.merchant_id);
    const queryClient = useQueryClient();
    const [customCategory, setCustomCategory] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("");
    const [dateRange, setDateRange] = useState({ from: null, to: null });
    const [page, setPage] = useState(1);
    const [categoryOpen, setCategoryOpen] = useState(false);
    const categoryRef = useRef(null);
    const dateParams = useMemo(() => pettyDateParams(dateRange), [dateRange]);
    useEffect(() => {
        if (!categoryOpen)
            return;
        const onDoc = (e) => {
            if (!categoryRef.current?.contains(e.target))
                setCategoryOpen(false);
        };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, [categoryOpen]);
    const fk = useMemo(() => outletId
        ? filtersKey(categoryFilter, dateParams.dateFrom, dateParams.dateTo, page)
        : "none", [outletId, categoryFilter, dateParams.dateFrom, dateParams.dateTo, page]);
    const sumFk = useMemo(() => outletId
        ? `${filtersKey(categoryFilter, dateParams.dateFrom, dateParams.dateTo, 0)}|sum`
        : "none", [outletId, categoryFilter, dateParams.dateFrom, dateParams.dateTo]);
    const categoriesQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.pettyCashCategories(outletId) : ["petty", "cat", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/petty-cash/categories");
            return res.data.categories;
        },
        enabled: Boolean(outletId),
    });
    const listQuery = useQuery({
        queryKey: outletId ? queryKeys.inventory.pettyCash(outletId, fk) : ["petty", "none"],
        queryFn: async () => {
            const res = await api.get("/inventory/petty-cash", {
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
            if (!outletId)
                return [];
            return fetchAllPettyCashPages(outletId, { ...(categoryFilter ? { category: categoryFilter } : {}), ...dateParams });
        },
        enabled: Boolean(outletId),
    });
    const periodTotal = useMemo(() => (fullSumQuery.data ?? []).reduce((s, r) => s + r.amount, 0), [fullSumQuery.data]);
    const form = useForm({
        resolver: zodResolver(logSchema),
        defaultValues: { amount: 0, category: "", description: "", receiptReference: "" },
    });
    const logMutation = useMutation({
        mutationFn: async (body) => {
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
        if (!outletId)
            return;
        const res = await api.get("/inventory/petty-cash", {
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
    return (_jsxs("div", { className: "space-y-8", children: [_jsxs("section", { className: "rounded-xl border border-border bg-card p-4", children: [_jsx("h2", { className: "mb-3 text-body font-semibold text-primary", children: "Log petty cash" }), _jsxs("form", { className: "flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start", onSubmit: form.handleSubmit((v) => {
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
                        }), children: [_jsxs("div", { className: "flex min-w-[8rem] flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Amount" }), _jsxs("div", { className: "flex h-9 items-center rounded-lg border border-border bg-surface px-2", children: [_jsx("span", { className: "text-muted", children: "\u20B9" }), _jsx("input", { type: "number", step: "0.01", className: "min-w-0 flex-1 border-0 bg-transparent px-1 text-body outline-none", ...form.register("amount") })] }), form.formState.errors.amount ? (_jsx("span", { className: "text-body text-danger", children: form.formState.errors.amount.message })) : null] }), _jsxs("label", { className: cn("flex min-w-[10rem] flex-1 flex-col gap-1", isAddingCategory && "lg:flex-[1.35]"), children: [_jsx("span", { className: "text-label uppercase tracking-wide text-muted", children: "Category" }), _jsxs("div", { className: "flex items-start gap-2", children: [_jsxs("select", { className: "h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-body", value: selectedCategory, onChange: (e) => {
                                                    const next = e.target.value;
                                                    form.setValue("category", next, { shouldValidate: true });
                                                    if (next !== "__add_new__")
                                                        setCustomCategory("");
                                                }, children: [_jsx("option", { value: "", children: "Select category\u2026" }), _jsx("option", { value: "__add_new__", children: "+ Add new category" }), (categoriesQuery.data ?? []).map((c) => (_jsx("option", { value: c, children: c }, c)))] }), isAddingCategory ? (_jsx(Input, { className: "w-[12rem] shrink-0", placeholder: "New category", value: customCategory, onChange: (e) => {
                                                    setCustomCategory(e.target.value);
                                                    if (e.target.value.trim())
                                                        form.clearErrors("category");
                                                } })) : null] }), _jsx("span", { className: "min-h-[1.25rem] text-body text-danger", children: form.formState.errors.category?.message ?? "" })] }), _jsx(Input, { className: cn("min-w-[12rem] flex-[2]", isAddingCategory && "lg:flex-[1.6]"), label: "Description", ...form.register("description"), error: form.formState.errors.description?.message }), _jsx(Input, { className: cn("min-w-[10rem]", isAddingCategory && "lg:min-w-[9rem]"), label: "Receipt ref. (optional)", ...form.register("receiptReference") }), _jsxs("div", { className: "flex min-w-[10rem] flex-col gap-1", children: [_jsx("span", { className: "text-label uppercase tracking-wide text-transparent select-none", children: "Action" }), _jsx(Button, { type: "submit", size: "md", loading: logMutation.isPending, children: "Record expense" })] })] }), logMutation.isError ? _jsx("p", { className: "mt-2 text-body text-danger", children: getApiErrorMessage(logMutation.error) }) : null] }), _jsxs("section", { children: [_jsxs("div", { className: "mb-3 flex flex-wrap items-center justify-between gap-3", children: [_jsx("h2", { className: "text-body font-semibold text-primary", children: "Ledger" }), _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsxs("div", { className: "relative", ref: categoryRef, children: [_jsxs("button", { type: "button", className: "inline-flex h-9 min-w-[10rem] items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 text-body text-primary", onClick: () => setCategoryOpen((o) => !o), "aria-expanded": categoryOpen, children: [_jsx("span", { className: "truncate", children: categoryFilter || "All categories" }), _jsx(ChevronDown, { className: "h-4 w-4 text-muted", strokeWidth: 1.75 })] }), categoryOpen ? (_jsxs("div", { className: "absolute right-0 top-full z-[220] mt-1 max-h-64 min-w-[10rem] overflow-y-auto rounded-lg border border-border bg-card py-1 shadow-lg", children: [_jsx("button", { type: "button", className: "block w-full px-3 py-2 text-left text-body text-primary hover:bg-surface", onClick: () => {
                                                            setCategoryFilter("");
                                                            setPage(1);
                                                            setCategoryOpen(false);
                                                        }, children: "All categories" }), (categoriesQuery.data ?? []).map((c) => (_jsx("button", { type: "button", className: "block w-full px-3 py-2 text-left text-body text-primary hover:bg-surface", onClick: () => {
                                                            setCategoryFilter(c);
                                                            setPage(1);
                                                            setCategoryOpen(false);
                                                        }, children: c }, c)))] })) : null] }), _jsx(DateRangePicker, { value: dateRange, onChange: (v) => { setDateRange(v); setPage(1); } }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => void exportCsv(), children: "Export CSV" })] })] }), listQuery.isLoading ? (_jsx(Spinner, {})) : listQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: getApiErrorMessage(listQuery.error) })) : (_jsxs(_Fragment, { children: [_jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Date / time" }), _jsx(TableCell, { children: "Category" }), _jsx(TableCell, { children: "Description" }), _jsx(TableCell, { className: "text-right", children: "Amount" }), _jsx(TableCell, { children: "Recorded by" }), _jsx(TableCell, { children: "Reference" })] }), (data?.items?.length ?? 0) === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { className: "py-8 text-center text-muted", style: { gridColumn: "1 / -1" }, children: "No entries in this range." }) })) : (data.items.map((r) => (_jsxs(TableRow, { children: [_jsx(TableCell, { className: "text-muted", children: format(parseISO(r.recordedAt), "dd MMM yyyy HH:mm") }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: r.category }) }), _jsx(TableCell, { children: r.description }), _jsx(TableCell, { className: "text-right font-medium tabular-nums", children: formatCurrency(r.amount) }), _jsx(TableCell, { className: "text-muted", children: r.paidByName ?? "—" }), _jsx(TableCell, { className: "text-muted", children: r.receiptReference ?? "—" })] }, r.id))))] }), _jsxs("p", { className: "mt-3 text-body text-muted", children: ["Total for selected period: ", _jsx("span", { className: "font-medium text-primary", children: formatCurrency(periodTotal) }), fullSumQuery.isFetching ? _jsx("span", { className: "ml-2 text-label", children: "(calculating\u2026)" }) : null] }), data && data.total > data.pageSize ? (_jsxs("div", { className: "mt-2 flex justify-center gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", disabled: page <= 1, onClick: () => setPage((p) => p - 1), children: "Previous" }), _jsxs("span", { className: "self-center text-body text-muted", children: ["Page ", page, " of ", Math.ceil(data.total / data.pageSize)] }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", disabled: page * data.pageSize >= data.total, onClick: () => setPage((p) => p + 1), children: "Next" })] })) : null] }))] })] }));
}
