import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useEffect } from "react";
import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import { ChevronLeft, ChevronRight, Filter, Package } from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { DateRangePicker } from "../../components/ui/DateRangePicker";
import { Input } from "../../components/ui/Input";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { downloadFile } from "../../lib/download";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { cn } from "../../lib/cn";
import { ReceiptDetailBody } from "../../components/receipts/ReceiptDetailBody";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import { useSocketEvent } from "../../hooks/useSocketEvent";
function toApiDate(d) {
    return format(startOfDay(d), "yyyy-MM-dd");
}
const COLS = "minmax(120px,1.2fr) minmax(140px,1fr) 100px minmax(100px,1fr) minmax(100px,1.2fr) minmax(88px,0.8fr)";
const PAYMENT_FILTER_OPTIONS = [
    { value: "", label: "All modes" },
    { value: "cash", label: "Cash" },
    { value: "card", label: "Card" },
    { value: "upi", label: "UPI" },
    { value: "wallet", label: "Wallet" },
    { value: "bnpl", label: "BNPL" },
    { value: "voucher", label: "Voucher" },
    { value: "custom", label: "Custom" },
];
function channelLabel(mode) {
    if (mode === "dine_in")
        return "Dine-in";
    if (mode === "takeaway")
        return "Takeaway";
    if (mode === "delivery")
        return "Delivery";
    return mode;
}
export function ReceiptsPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const [page, setPage] = useState(1);
    const pageSize = 20;
    const [search, setSearch] = useState("");
    const [searchDebounced, setSearchDebounced] = useState("");
    const [range, setRange] = useState(() => ({
        from: startOfDay(new Date()),
        to: endOfDay(new Date()),
    }));
    const [paymentMode, setPaymentMode] = useState("");
    const [filterOpen, setFilterOpen] = useState(false);
    const [detailOrderId, setDetailOrderId] = useState(null);
    const [exporting, setExporting] = useState(false);
    useSocketEvent("PAYMENT_COMPLETED", (payload) => {
        if (!outletId)
            return;
        if (payload?.outlet_id && payload.outlet_id !== outletId)
            return;
        void queryClient.invalidateQueries({ queryKey: ["receipts", "list", outletId] });
    });
    useSocketEvent("ORDER_STATUS_UPDATED", (payload) => {
        if (!outletId)
            return;
        if (payload?.outlet_id && payload.outlet_id !== outletId)
            return;
        if (payload?.status !== "completed")
            return;
        void queryClient.invalidateQueries({ queryKey: ["receipts", "list", outletId] });
    });
    const { rangeFrom, rangeTo } = useMemo(() => {
        const now = new Date();
        if (!range.from && !range.to) {
            const d = startOfDay(now);
            return { rangeFrom: d, rangeTo: endOfDay(now) };
        }
        const from = range.from ?? startOfDay(now);
        const to = range.to ?? endOfDay(from);
        return { rangeFrom: from, rangeTo: to };
    }, [range.from, range.to]);
    const paramsKey = useMemo(() => JSON.stringify({
        page,
        pageSize,
        search: searchDebounced,
        from: toApiDate(rangeFrom),
        to: toApiDate(rangeTo),
        paymentMode,
    }), [page, pageSize, searchDebounced, rangeFrom, rangeTo, paymentMode]);
    const listQuery = useQuery({
        queryKey: outletId ? queryKeys.receipts.list(outletId, paramsKey) : ["receipts", "none"],
        queryFn: async () => {
            const res = await api.get("/receipts", {
                params: {
                    page,
                    pageSize,
                    billNumber: searchDebounced.trim() || undefined,
                    dateFrom: toApiDate(rangeFrom),
                    dateTo: toApiDate(rangeTo),
                    paymentMode: paymentMode || undefined,
                },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    useEffect(() => {
        if (!filterOpen)
            return;
        const onDoc = (e) => {
            const t = e.target;
            if (!t.closest("[data-payment-filter]"))
                setFilterOpen(false);
        };
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, [filterOpen]);
    const runSearch = () => {
        setSearchDebounced(search);
        setPage(1);
    };
    const exportCsv = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            const res = await api.get("/receipts", {
                responseType: "blob",
                params: {
                    export: "csv",
                    billNumber: searchDebounced.trim() || undefined,
                    dateFrom: toApiDate(rangeFrom),
                    dateTo: toApiDate(rangeTo),
                    paymentMode: paymentMode || undefined,
                },
            });
            downloadFile(res.data, `receipts-${format(new Date(), "yyyy-MM-dd")}.csv`);
        }
        catch (e) {
            emitToast(getApiErrorMessage(e));
        }
        finally {
            setExporting(false);
        }
    };
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to view receipts." });
    }
    const rows = listQuery.data?.items ?? [];
    const total = listQuery.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return (_jsxs("div", { className: "flex min-h-0 flex-1 flex-col", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Receipts" }), _jsxs("div", { className: "mt-4 flex flex-wrap items-center gap-2", children: [_jsx(Input, { className: "max-w-xs", placeholder: "Search bill number\u2026", value: search, onChange: (e) => setSearch(e.target.value), onKeyDown: (e) => e.key === "Enter" && runSearch() }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: runSearch, children: "Search" }), _jsx(DateRangePicker, { value: range, onChange: (v) => { setRange(v); setPage(1); } }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: () => {
                            setRange({ from: startOfDay(new Date()), to: endOfDay(new Date()) });
                            setPaymentMode("");
                            setSearch("");
                            setSearchDebounced("");
                            setPage(1);
                        }, children: "Today" }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", loading: exporting, onClick: () => void exportCsv(), children: "Export" })] }), _jsx("div", { className: "relative mt-4 min-h-0 flex-1", children: listQuery.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : listQuery.isError ? (_jsx("p", { className: "text-body text-danger", children: "Could not load receipts." })) : rows.length === 0 ? (_jsxs("div", { className: "flex flex-col items-center justify-center py-20 text-center", children: [_jsx(Package, { className: "h-16 w-16 text-muted/50", strokeWidth: 1 }), _jsx("p", { className: "mt-4 text-heading text-muted", children: "No data" })] })) : (_jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Bill number" }), _jsx(TableCell, { children: "Created at" }), _jsx(TableCell, { children: "Channel" }), _jsx(TableCell, { children: _jsxs("span", { className: "inline-flex items-center gap-1", children: ["Payment", _jsxs("div", { className: "relative", "data-payment-filter": true, children: [_jsx("button", { type: "button", className: cn("rounded p-1 hover:bg-surface", paymentMode && "text-accent"), "aria-label": "Filter by payment mode", onClick: () => setFilterOpen((o) => !o), children: _jsx(Filter, { className: "h-3.5 w-3.5" }) }), filterOpen ? (_jsx("div", { className: "absolute right-0 top-full z-50 mt-1 min-w-[140px] rounded-lg border border-border bg-card p-2 shadow-lg", "data-payment-filter": true, children: PAYMENT_FILTER_OPTIONS.map((o) => (_jsx("button", { type: "button", className: "block w-full rounded px-2 py-1.5 text-left text-body hover:bg-surface", onClick: () => {
                                                                setPaymentMode(o.value);
                                                                setFilterOpen(false);
                                                                setPage(1);
                                                            }, children: o.label }, o.value || "all"))) })) : null] })] }) }), _jsx(TableCell, { children: "Customer mobile" }), _jsx(TableCell, { className: "text-right", children: "Total" })] }), rows.map((row) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: _jsx("button", { type: "button", className: "font-medium text-accent hover:underline", onClick: () => setDetailOrderId(row.id), children: row.billNumber ?? "—" }) }), _jsx(TableCell, { className: "text-muted", children: format(parseISO(row.createdAt), "dd MMM yyyy, HH:mm") }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: channelLabel(row.serviceMode) }) }), _jsx(TableCell, { className: "truncate text-muted", title: row.paymentModes, children: row.paymentModes || "—" }), _jsx(TableCell, { className: "text-muted", children: row.customerMobile ?? "—" }), _jsx(TableCell, { className: "text-right font-medium tabular-nums text-primary", children: formatCurrency(row.totalAmount) })] }, row.id)))] })) }), rows.length > 0 ? (_jsxs("div", { className: "mt-4 flex items-center justify-center gap-4", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page <= 1, "aria-label": "Previous page", onClick: () => setPage((p) => Math.max(1, p - 1)), children: _jsx(ChevronLeft, { className: "h-5 w-5" }) }), _jsxs("span", { className: "text-body text-muted", children: ["Page ", page, " of ", totalPages] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page >= totalPages, "aria-label": "Next page", onClick: () => setPage((p) => p + 1), children: _jsx(ChevronRight, { className: "h-5 w-5" }) })] })) : null, _jsx(SlideOver, { isOpen: Boolean(detailOrderId), onClose: () => setDetailOrderId(null), title: "Receipt detail", className: "max-w-lg", children: detailOrderId ? (_jsx(ReceiptDetailBody, { orderId: detailOrderId, outletId: outletId, onRefunded: () => {
                        void queryClient.invalidateQueries({ queryKey: ["receipts", "list", outletId] });
                    } })) : null })] }));
}
