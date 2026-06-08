import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePreferences } from "../../hooks/usePreferences";
import { Eye, Download, Upload, Plus } from "lucide-react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { DateRangePicker } from "../../components/ui/DateRangePicker";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { Button } from "../../components/ui/Button";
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
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS_WITH_LOYALTY = "minmax(140px,1fr) minmax(170px,1.3fr) 120px 120px 140px 120px 72px";
const COLS_WITHOUT_LOYALTY = "minmax(140px,1fr) minmax(170px,1.3fr) 120px 120px 140px 72px";
function ymd(d) {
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
    const [tiers, setTiers] = useState([]);
    const [range, setRange] = useState({ from: null, to: null });
    const [minSpend, setMinSpend] = useState("");
    const [maxSpend, setMaxSpend] = useState("");
    const [sort, setSort] = useState("lastSeenAt");
    const [page, setPage] = useState(1);
    const [openId, setOpenId] = useState(null);
    const [addOpen, setAddOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [importFile, setImportFile] = useState(null);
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
            const res = await api.get("/customers", {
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
        queryFn: async () => (await api.get(`/customers/${openId}`)).data,
        enabled: Boolean(openId),
    });
    const createMutation = useMutation({
        mutationFn: async (payload) => (await api.post("/customers", payload)).data,
        onSuccess: () => {
            setAddOpen(false);
            void queryClient.invalidateQueries({ queryKey: queryKeys.customers(merchantId || "none", "") });
            emitToast("Customer created.", "info");
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const exportMutation = useMutation({
        mutationFn: async () => await api.get("/customers/export", {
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
            downloadFile(res.data, `customers-${new Date().toISOString().slice(0, 10)}.csv`);
        },
        onError: (e) => emitToast(getApiErrorMessage(e)),
    });
    const importMutation = useMutation({
        mutationFn: async () => {
            if (!importFile)
                throw new Error("Please select a CSV file.");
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
        const set = new Set(tiers);
        for (const row of rows) {
            if (row.loyaltyTier)
                set.add(row.loyaltyTier);
        }
        return [...set].sort((a, b) => a.localeCompare(b));
    }, [rows, tiers]);
    const colTemplate = loyaltyEnabled ? COLS_WITH_LOYALTY : COLS_WITHOUT_LOYALTY;
    const colSpan = loyaltyEnabled ? 7 : 6;
    return (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Input, { className: "min-w-[240px] flex-1", placeholder: "Search by Mobile and Name", value: q, onChange: (e) => {
                            setQ(e.target.value);
                            setPage(1);
                        } }), _jsxs(Button, { type: "button", variant: "secondary", onClick: () => setFiltersOpen((v) => !v), children: ["Filters ", filterCount > 0 ? `(${filterCount})` : ""] }), _jsxs(Button, { type: "button", variant: "secondary", className: "gap-1", onClick: () => setImportOpen(true), children: [_jsx(Upload, { className: "h-4 w-4" }), " Import"] }), _jsxs(Button, { type: "button", variant: "secondary", className: "gap-1", onClick: () => exportMutation.mutate(), loading: exportMutation.isPending, children: [_jsx(Download, { className: "h-4 w-4" }), " Export"] }), canManage ? (_jsxs(Button, { type: "button", className: "gap-1", onClick: () => setAddOpen(true), children: [_jsx(Plus, { className: "h-4 w-4" }), " Add Customer"] })) : null] }), filtersOpen ? (_jsxs("div", { className: "grid grid-cols-1 gap-3 rounded-lg border border-border bg-card p-3 md:grid-cols-2", children: [loyaltyEnabled ? (_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-label text-muted", children: "Loyalty Tier" }), _jsx("div", { className: "flex flex-wrap gap-2", children: tierOptions.map((t) => {
                                    const on = tiers.includes(t);
                                    return (_jsx("button", { type: "button", className: `rounded-md border px-2 py-1 text-label ${on ? "border-accent bg-accent/10 text-primary" : "border-border text-muted"}`, onClick: () => {
                                            setTiers((old) => (old.includes(t) ? old.filter((x) => x !== t) : [...old, t]));
                                            setPage(1);
                                        }, children: t }, t));
                                }) })] })) : null, _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(DateRangePicker, { value: range, onChange: (v) => { setRange(v); setPage(1); } }), _jsx(Input, { className: "w-28", placeholder: "Min spend", value: minSpend, onChange: (e) => { setMinSpend(e.target.value); setPage(1); } }), _jsx(Input, { className: "w-28", placeholder: "Max spend", value: maxSpend, onChange: (e) => { setMaxSpend(e.target.value); setPage(1); } })] })] })) : null, _jsx("div", { className: "rounded-xl border border-border bg-card", children: _jsxs(Table, { columnTemplate: colTemplate, className: "overflow-visible", children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Mobile" }), _jsx(TableCell, { children: "Customer Name" }), _jsx(TableCell, { className: "text-right", children: _jsx("button", { type: "button", onClick: () => setSort("totalOrders"), children: "Order Count" }) }), _jsx(TableCell, { className: "text-right", children: _jsx("button", { type: "button", onClick: () => setSort("totalSpend"), children: "Order Value" }) }), _jsx(TableCell, { children: _jsx("button", { type: "button", onClick: () => setSort("lastSeenAt"), children: "Last Seen" }) }), loyaltyEnabled ? _jsx(TableCell, { children: "Tier" }) : null, _jsx(TableCell, {})] }), listQuery.isLoading ? (_jsx(TableRow, { children: _jsx(TableCell, { colSpan: colSpan, children: _jsx("div", { className: "flex justify-center py-8", children: _jsx(Spinner, {}) }) }) })) : rows.length === 0 ? (_jsx(TableRow, { children: _jsx(TableCell, { colSpan: colSpan, children: _jsx("p", { className: "py-12 text-center text-muted", children: "No data" }) }) })) : (rows.map((r) => (_jsxs(TableRow, { onClick: () => setOpenId(r.id), children: [_jsx(TableCell, { className: "tabular-nums", children: r.mobile }), _jsx(TableCell, { className: "font-medium", children: r.name }), _jsx(TableCell, { className: "text-right", children: r.totalOrders }), _jsx(TableCell, { className: "text-right", children: formatCurrency(r.totalSpend) }), _jsx(TableCell, { className: "text-muted", children: r.lastSeenAt ? formatDistanceToNow(parseISO(r.lastSeenAt), { addSuffix: true }) : "—" }), loyaltyEnabled ? (_jsx(TableCell, { children: _jsx("span", { className: `inline-flex rounded px-2 py-0.5 text-label ${loyaltyTierClass(r.loyaltyTier)}`, style: loyaltyTierBadgeStyle(r.loyaltyTierColor), children: r.loyaltyTier ?? "—" }) })) : null, _jsx(TableCell, { children: _jsx("button", { type: "button", className: "rounded p-1 text-muted hover:bg-surface", onClick: (e) => { e.stopPropagation(); setOpenId(r.id); }, children: _jsx(Eye, { className: "h-4 w-4" }) }) })] }, r.id))))] }) }), _jsxs("div", { className: "flex items-center justify-between", children: [_jsx(Button, { type: "button", variant: "secondary", size: "sm", disabled: !canPrev, onClick: () => setPage((p) => Math.max(1, p - 1)), children: "Prev" }), _jsxs("p", { className: "text-label text-muted", children: ["Page ", page] }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", disabled: !canNext, onClick: () => setPage((p) => p + 1), children: "Next" })] }), _jsx(CustomerDetailSlideOver, { isOpen: Boolean(openId), onClose: () => setOpenId(null), detail: detailQuery.data ?? null, loading: detailQuery.isLoading, loyaltyEnabled: loyaltyEnabled }), _jsx(AddCustomerSlideOver, { isOpen: addOpen, onClose: () => setAddOpen(false), onSubmit: (payload) => createMutation.mutate(payload), loading: createMutation.isPending }), _jsx(Modal, { open: importOpen, title: "Import Customers CSV", onClose: () => setImportOpen(false), footer: _jsxs(_Fragment, { children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => setImportOpen(false), children: "Cancel" }), _jsx(Button, { type: "button", loading: importMutation.isPending, onClick: () => importMutation.mutate(), children: "Upload" })] }), children: _jsxs("div", { className: "space-y-2", children: [_jsx("p", { className: "text-body text-muted", children: "CSV columns: name, mobile, email, birthday(DD-MM-YYYY)" }), _jsx("input", { type: "file", accept: ".csv,text/csv", onChange: (e) => setImportFile(e.target.files?.[0] ?? null) })] }) })] }));
}
function CustomerDetailSlideOver({ isOpen, onClose, detail, loading, loyaltyEnabled, }) {
    const canAdjust = usePermission("can_manage_customers");
    const queryClient = useQueryClient();
    const [tab, setTab] = useState("orders");
    const [adjMode, setAdjMode] = useState("add");
    const [adjPoints, setAdjPoints] = useState("");
    const [adjReason, setAdjReason] = useState("");
    const adjustMutation = useMutation({
        mutationFn: async () => {
            if (!detail)
                throw new Error("Customer not loaded");
            const abs = Math.max(0, Math.floor(Number(adjPoints || 0)));
            if (!abs)
                throw new Error("Enter points greater than 0.");
            const signed = adjMode === "add" ? abs : -abs;
            return (await api.post(`/customers/${detail.id}/loyalty/adjust`, { points: signed, reason: adjReason })).data;
        },
        onSuccess: () => {
            if (!detail)
                return;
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
        if (!detail || !loyaltyEnabled)
            return null;
        const percent = Math.max(0, Math.min(100, Number(detail.tierProgressPercent ?? 0)));
        const note = detail.nextTier
            ? `Rs ${Number(detail.spendToNextTier ?? 0).toLocaleString("en-IN")} more to reach ${detail.nextTier.tierName}`
            : "Maximum tier reached.";
        return { percent, note };
    }, [detail, loyaltyEnabled]);
    return (_jsx(SlideOver, { isOpen: isOpen, onClose: onClose, title: "Customer profile", className: "max-w-5xl", children: loading || !detail ? (_jsx("div", { className: "flex justify-center py-12", children: _jsx(Spinner, {}) })) : (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex items-center gap-3", children: [_jsx(Avatar, { name: detail.name }), _jsxs("div", { children: [_jsx("h3", { className: "text-title font-semibold text-primary", children: detail.name }), _jsxs("p", { className: "text-body text-muted", children: [detail.mobile, detail.email ? ` · ${detail.email}` : ""] })] }), loyaltyEnabled && detail.loyaltyTier ? (_jsx("span", { className: `ml-auto rounded px-2 py-1 text-label ${loyaltyTierClass(detail.loyaltyTier)}`, style: loyaltyTierBadgeStyle(detail.currentTier?.colorHex), children: detail.loyaltyTier })) : null] }), loyaltyEnabled ? (_jsxs("div", { children: [_jsx("div", { className: "h-2 w-full rounded bg-surface", children: _jsx("div", { className: "h-2 rounded bg-accent", style: { width: `${progress?.percent ?? 0}%` } }) }), _jsx("p", { className: "mt-1 text-label text-muted", children: progress?.note })] })) : null, _jsxs("div", { className: `grid grid-cols-2 gap-2 ${loyaltyEnabled ? "md:grid-cols-4" : "md:grid-cols-3"}`, children: [_jsx(Metric, { label: "Total Orders", value: String(detail.totalOrders) }), _jsx(Metric, { label: "Total Spend", value: formatCurrency(detail.totalSpend) }), _jsx(Metric, { label: "Avg Order Value", value: formatCurrency(detail.averageOrderValue) }), loyaltyEnabled ? _jsx(Metric, { label: "Loyalty Points", value: String(detail.loyaltyPoints ?? 0) }) : null] }), _jsx("div", { className: "flex gap-2", children: ["orders", "reservations", ...(loyaltyEnabled ? ["loyalty"] : [])].map((t) => (_jsx(Button, { type: "button", size: "sm", variant: tab === t ? "primary" : "secondary", onClick: () => setTab(t), children: t === "orders" ? "Order History" : t === "reservations" ? "Reservation History" : "Loyalty History" }, t))) }), tab === "orders" ? (_jsx("div", { className: "space-y-2", children: detail.recentOrders.map((o) => (_jsxs("div", { className: "rounded border border-border p-2 text-body", children: ["#", o.orderNo, " \u00B7 ", formatCurrency(o.grandTotal), " \u00B7 ", o.status] }, o.id))) })) : null, tab === "reservations" ? (_jsx("div", { className: "space-y-2", children: detail.recentReservations.map((r) => (_jsxs("div", { className: "rounded border border-border p-2 text-body", children: [r.reservationDate, " ", r.reservationTime, " \u00B7 ", r.partySize, " pax \u00B7 ", r.status] }, r.id))) })) : null, loyaltyEnabled && tab === "loyalty" ? (_jsxs("div", { className: "space-y-2", children: [(detail.loyaltyTransactions ?? []).map((t) => (_jsxs("div", { className: "rounded border border-border p-2 text-body", children: [_jsx("span", { className: "mr-2 font-semibold", children: t.transactionType }), _jsx("span", { className: t.points >= 0 ? "text-success" : "text-danger", children: t.points > 0 ? `+${t.points}` : t.points }), _jsx("span", { className: "ml-2 text-muted", children: t.description })] }, t.id))), canAdjust ? (_jsxs("div", { className: "mt-3 space-y-2 rounded border border-border p-3", children: [_jsx("p", { className: "text-label font-semibold text-primary", children: "Adjust points" }), _jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { type: "button", size: "sm", variant: adjMode === "add" ? "primary" : "secondary", onClick: () => setAdjMode("add"), children: "Add" }), _jsx(Button, { type: "button", size: "sm", variant: adjMode === "deduct" ? "primary" : "secondary", onClick: () => setAdjMode("deduct"), children: "Deduct" })] }), _jsx(Input, { label: adjMode === "add" ? "Points to add" : "Points to deduct", value: adjPoints, onChange: (e) => setAdjPoints(e.target.value.replace(/\D/g, "")), placeholder: "Enter points" }), _jsx(Input, { label: "Reason", value: adjReason, onChange: (e) => setAdjReason(e.target.value) }), _jsx(Button, { type: "button", size: "sm", loading: adjustMutation.isPending, onClick: () => adjustMutation.mutate(), children: "Submit" })] })) : null] })) : null] })) }));
}
function Metric({ label, value }) {
    return (_jsxs("div", { className: "rounded border border-border bg-card p-2", children: [_jsx("p", { className: "text-label text-muted", children: label }), _jsx("p", { className: "text-heading font-semibold text-primary", children: value })] }));
}
function AddCustomerSlideOver({ isOpen, onClose, onSubmit, loading, }) {
    const [name, setName] = useState("");
    const [mobile, setMobile] = useState("");
    const [email, setEmail] = useState("");
    const [birthday, setBirthday] = useState(null);
    const [anniversary, setAnniversary] = useState(null);
    const [address, setAddress] = useState("");
    return (_jsx(SlideOver, { isOpen: isOpen, onClose: onClose, title: "Add customer", children: _jsxs("div", { className: "space-y-3", children: [_jsx(Input, { label: "Name", value: name, onChange: (e) => setName(e.target.value) }), _jsx(Input, { label: "Mobile", value: mobile, onChange: (e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10)) }), _jsx(Input, { label: "Email", value: email, onChange: (e) => setEmail(e.target.value) }), _jsxs("div", { children: [_jsx("p", { className: "mb-1 text-label text-muted", children: "Birthday" }), _jsx(DatePicker, { value: birthday, onChange: setBirthday })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-1 text-label text-muted", children: "Anniversary" }), _jsx(DatePicker, { value: anniversary, onChange: setAnniversary })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "text-label text-muted", children: "Address" }), _jsx("textarea", { className: "mt-1 min-h-[5rem] w-full rounded-lg border border-border bg-card px-3 py-2", value: address, onChange: (e) => setAddress(e.target.value) })] }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancel" }), _jsx(Button, { type: "button", loading: loading, onClick: () => {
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
                            }, children: "Save" })] })] }) }));
}
