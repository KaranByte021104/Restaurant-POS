import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { BackButton } from '../../components/ui/BackButton';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { Filter, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { ReceiptDetailBody } from "../../components/receipts/ReceiptDetailBody";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { SlideOver } from "../../components/ui/SlideOver";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const COLS = "minmax(120px,1.2fr) minmax(140px,1fr) 100px minmax(100px,1fr) minmax(100px,1.2fr) minmax(88px,0.8fr)";
function channelLabel(mode) {
    if (mode === "dine_in")
        return "Dine-in";
    if (mode === "takeaway")
        return "Takeaway";
    if (mode === "delivery")
        return "Delivery";
    return mode;
}
export function InvoicesReportPage() {
    const outletId = useEffectiveOutletId();
    const queryClient = useQueryClient();
    const { range, setRange, apiParams } = useReportDateRange();
    const [page, setPage] = useState(1);
    const pageSize = 50;
    const [exporting, setExporting] = useState(false);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [detailOrderId, setDetailOrderId] = useState(null);
    const [serviceMode, setServiceMode] = useState("");
    const [paymentMode, setPaymentMode] = useState("");
    const [staffId, setStaffId] = useState("");
    const [minAmount, setMinAmount] = useState("");
    const [maxAmount, setMaxAmount] = useState("");
    const filterKey = useMemo(() => JSON.stringify({ serviceMode, paymentMode, staffId, minAmount, maxAmount }), [serviceMode, paymentMode, staffId, minAmount, maxAmount]);
    const list = useQuery({
        queryKey: outletId
            ? queryKeys.reports.invoices(outletId, apiParams.dateFrom, apiParams.dateTo, filterKey)
            : ["r", "inv", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/invoices", {
                params: {
                    ...apiParams,
                    page,
                    pageSize,
                    serviceMode: serviceMode || undefined,
                    paymentMode: paymentMode || undefined,
                    staffId: staffId || undefined,
                    minAmount: minAmount.trim() || undefined,
                    maxAmount: maxAmount.trim() || undefined,
                },
            });
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const staffQ = useQuery({
        queryKey: queryKeys.settings.staff.list,
        queryFn: async () => {
            const res = await api.get("/settings/staff");
            return res.data;
        },
        enabled: Boolean(outletId),
    });
    const activeFilterCount = useMemo(() => {
        let n = 0;
        if (serviceMode)
            n++;
        if (paymentMode)
            n++;
        if (staffId)
            n++;
        if (minAmount.trim())
            n++;
        if (maxAmount.trim())
            n++;
        return n;
    }, [serviceMode, paymentMode, staffId, minAmount, maxAmount]);
    const onExport = async () => {
        if (!outletId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/invoices", `invoices-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, {
                ...apiParams,
                serviceMode: serviceMode || undefined,
                paymentMode: paymentMode || undefined,
                staffId: staffId || undefined,
                minAmount: minAmount.trim() || undefined,
                maxAmount: maxAmount.trim() || undefined,
            });
        }
        catch (e) {
            emitToast(getApiErrorMessage(e));
        }
        finally {
            setExporting(false);
        }
    };
    const items = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const revenue = items.reduce((s, r) => s + r.totalAmount, 0);
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to view reports." });
    }
    return (_jsxs(_Fragment, { children: [_jsx(BackButton, { fallback: "/app/reports", label: "Back to Reports" }), _jsx(ReportLayout, { title: "Invoices", description: "Invoice-level listing with optional filters.", dateRange: range, onDateRangeChange: (v) => {
                    setRange(v);
                    setPage(1);
                }, onExport: onExport, isExporting: exporting, extraControls: _jsxs("div", { className: "flex w-full flex-col gap-3", children: [_jsxs(Button, { type: "button", variant: "secondary", size: "sm", className: "w-fit gap-2", onClick: () => setFiltersOpen((o) => !o), children: [_jsx(Filter, { className: "h-4 w-4" }), "Filters", activeFilterCount > 0 ? (_jsx(Badge, { variant: "neutral", className: "min-w-[1.25rem] justify-center", children: activeFilterCount })) : null] }), filtersOpen ? (_jsxs("div", { className: "flex flex-wrap gap-3 rounded-xl border border-border bg-card p-4", children: [_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx("span", { className: "w-full text-label text-muted", children: "Service mode" }), ["", "dine_in", "takeaway", "delivery"].map((v) => (_jsx(Button, { type: "button", size: "sm", variant: serviceMode === v ? "primary" : "secondary", onClick: () => {
                                                setServiceMode(v);
                                                setPage(1);
                                            }, children: v ? channelLabel(v) : "All" }, v || "all")))] }), _jsxs("div", { children: [_jsx("label", { className: "text-label text-muted", children: "Payment mode" }), _jsxs("select", { className: "mt-1 block w-40 rounded-lg border border-border bg-card px-2 py-1.5 text-body", value: paymentMode, onChange: (e) => {
                                                setPaymentMode(e.target.value);
                                                setPage(1);
                                            }, children: [_jsx("option", { value: "", children: "All" }), _jsx("option", { value: "cash", children: "Cash" }), _jsx("option", { value: "card", children: "Card" }), _jsx("option", { value: "upi", children: "UPI" }), _jsx("option", { value: "wallet", children: "Wallet" }), _jsx("option", { value: "bnpl", children: "BNPL" }), _jsx("option", { value: "voucher", children: "Voucher" }), _jsx("option", { value: "custom", children: "Custom" })] })] }), _jsxs("div", { children: [_jsx("label", { className: "text-label text-muted", children: "Staff" }), _jsxs("select", { className: "mt-1 block w-48 rounded-lg border border-border bg-card px-2 py-1.5 text-body", value: staffId, onChange: (e) => {
                                                setStaffId(e.target.value);
                                                setPage(1);
                                            }, children: [_jsx("option", { value: "", children: "All" }), (staffQ.data ?? []).map((s) => (_jsx("option", { value: s.id, children: s.fullName }, s.id)))] })] }), _jsxs("div", { className: "flex flex-wrap items-end gap-2", children: [_jsx(Input, { label: "Min amount", value: minAmount, onChange: (e) => setMinAmount(e.target.value), className: "w-28" }), _jsx(Input, { label: "Max amount", value: maxAmount, onChange: (e) => setMaxAmount(e.target.value), className: "w-28" })] })] })) : null] }), children: list.isLoading ? (_jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })) : list.isError ? (_jsx("p", { className: "text-body text-danger", children: "Could not load report." })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "space-y-1", children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Total invoices (range)", value: String(total) }), _jsx(MetricCard, { label: "Revenue (this page)", value: formatCurrency(revenue) }), _jsx(MetricCard, { label: "Avg invoice (this page)", value: formatCurrency(items.length ? revenue / items.length : 0) }), _jsx(MetricCard, { label: "Refunded invoices", value: "\u2014" })] }), _jsx("p", { className: "text-label text-muted", children: "Revenue metrics above use the current table page only. Export CSV includes the full date range." })] }), _jsxs(Table, { columnTemplate: COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Bill number" }), _jsx(TableCell, { children: "Created at" }), _jsx(TableCell, { children: "Channel" }), _jsx(TableCell, { children: "Payment" }), _jsx(TableCell, { children: "Customer mobile" }), _jsx(TableCell, { className: "text-right", children: "Total" })] }), items.map((row) => (_jsxs(TableRow, { children: [_jsx(TableCell, { children: _jsx("button", { type: "button", className: "font-medium text-accent hover:underline", onClick: () => setDetailOrderId(row.orderId), children: row.invoiceNumber ?? "—" }) }), _jsx(TableCell, { className: "text-muted", children: format(parseISO(row.createdAt), "dd MMM yyyy, HH:mm") }), _jsx(TableCell, { children: _jsx(Badge, { variant: "neutral", children: channelLabel(row.serviceMode) }) }), _jsx(TableCell, { className: "truncate text-muted", title: row.paymentModes, children: row.paymentModes || "—" }), _jsx(TableCell, { className: "text-muted", children: row.customerMobile ?? "—" }), _jsx(TableCell, { className: "text-right font-medium tabular-nums", children: formatCurrency(row.totalAmount) })] }, row.orderId)))] }), total > 0 ? (_jsxs("div", { className: "flex items-center justify-center gap-4", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page <= 1, onClick: () => setPage((p) => Math.max(1, p - 1)), children: _jsx(ChevronLeft, { className: "h-5 w-5" }) }), _jsxs("span", { className: "text-body text-muted", children: ["Page ", page, " of ", totalPages] }), _jsx(Button, { type: "button", variant: "ghost", size: "sm", disabled: page >= totalPages, onClick: () => setPage((p) => p + 1), children: _jsx(ChevronRight, { className: "h-5 w-5" }) })] })) : null, _jsx(SlideOver, { isOpen: Boolean(detailOrderId), onClose: () => setDetailOrderId(null), title: "Receipt detail", className: "max-w-lg", children: detailOrderId ? (_jsx(ReceiptDetailBody, { orderId: detailOrderId, outletId: outletId, onRefunded: () => {
                                    void list.refetch();
                                    void queryClient.invalidateQueries({ queryKey: ["reports"] });
                                } })) : null })] })) })] }));
}
