import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateRangePicker } from "../../components/ui/DateRangePicker";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { cn } from "../../lib/cn";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
const OUTLET_COLS = "minmax(140px,1.3fr) minmax(88px,0.9fr) 72px minmax(88px,1fr) minmax(88px,1fr) minmax(160px,1.4fr) minmax(140px,1.2fr)";
const LINE_COLORS = [
    reportChartPalette.accent,
    reportChartPalette.success,
    reportChartPalette.warning,
    reportChartPalette.muted,
    "#8b5cf6",
    "#06b6d4",
];
function paymentMixSegments(mix) {
    const entries = Object.entries(mix)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    if (total <= 0)
        return null;
    return entries.map(([mode, v]) => ({ mode, pct: (v / total) * 100 }));
}
function PaymentMixBar({ mix }) {
    const segs = paymentMixSegments(mix);
    if (!segs?.length)
        return _jsx("span", { className: "text-label text-muted", children: "\u2014" });
    return (_jsx("div", { className: "flex h-2.5 w-full max-w-[200px] overflow-hidden rounded-full bg-surface", children: segs.map((s, i) => (_jsx("div", { className: "h-full min-w-[2px]", style: {
                width: `${s.pct}%`,
                backgroundColor: LINE_COLORS[i % LINE_COLORS.length],
            }, title: `${s.mode}: ${s.pct.toFixed(0)}%` }, s.mode))) }));
}
export function MultiOutletReportPage() {
    const navigate = useNavigate();
    const role = useAuthStore((s) => s.user?.role);
    const merchantId = useAuthStore((s) => s.user?.merchant_id ?? "");
    const outletId = useEffectiveOutletId();
    const { range, setRange, apiParams } = useReportDateRange();
    const [searchParams, setSearchParams] = useSearchParams();
    const [exporting, setExporting] = useState(false);
    const selectedOutletId = searchParams.get("outlet")?.trim() ?? "";
    useEffect(() => {
        if (role && role !== "owner") {
            emitToast("Multi-outlet reports are available to owners only.", "error");
            navigate("/app/reports", { replace: true });
        }
    }, [role, navigate]);
    const setOutletParam = (id) => {
        const p = new URLSearchParams(searchParams);
        if (id)
            p.set("outlet", id);
        else
            p.delete("outlet");
        setSearchParams(p, { replace: true });
    };
    const q = useQuery({
        queryKey: merchantId ? queryKeys.reports.multiOutlet(merchantId, apiParams.dateFrom, apiParams.dateTo) : ["r", "mo", "none"],
        queryFn: async () => {
            const res = await api.get("/reports/multi-outlet", { params: apiParams });
            return res.data;
        },
        enabled: role === "owner" && Boolean(merchantId && outletId),
    });
    const byOutlet = q.data?.byOutlet ?? [];
    const totalOutlets = byOutlet.length;
    const top6Ids = useMemo(() => {
        const ranks = q.data?.comparison.ranks ?? [];
        return ranks.slice(0, 6).map((r) => r.outletId);
    }, [q.data?.comparison.ranks]);
    const outletMeta = useMemo(() => {
        const m = new Map();
        for (const r of byOutlet)
            m.set(r.outletId, r);
        return m;
    }, [byOutlet]);
    const lineSpec = useMemo(() => {
        const days = q.data?.byDay ?? [];
        const data = days.map((d) => {
            const row = {
                date: format(parseISO(`${d.date}T12:00:00`), "d MMM"),
            };
            for (const oid of top6Ids) {
                row[`s_${oid}`] = d.byOutlet[oid] ?? 0;
            }
            return row;
        });
        const lines = top6Ids.map((oid, i) => {
            const meta = outletMeta.get(oid);
            const base = LINE_COLORS[i % LINE_COLORS.length] ?? reportChartPalette.muted;
            const dim = Boolean(selectedOutletId && selectedOutletId !== oid);
            return {
                dataKey: `s_${oid}`,
                name: meta?.outletName ?? oid,
                stroke: dim ? "hsl(var(--border))" : base,
            };
        });
        return { data, lines };
    }, [q.data?.byDay, top6Ids, outletMeta, selectedOutletId]);
    const ranks = q.data?.comparison.ranks ?? [];
    const bestId = ranks[0]?.outletId;
    const leastId = q.data?.comparison.leastPerformingOutlet && ranks.length > 1 ? ranks[ranks.length - 1]?.outletId : undefined;
    const onExport = async () => {
        if (!merchantId)
            return;
        setExporting(true);
        try {
            await exportReportCsv("/reports/multi-outlet", `multi-outlet-${apiParams.dateFrom}-${apiParams.dateTo}.csv`, apiParams);
        }
        catch (e) {
            emitToast(getApiErrorMessage(e));
        }
        finally {
            setExporting(false);
        }
    };
    if (role !== "owner") {
        return null;
    }
    if (!outletId) {
        return _jsx("p", { className: "text-body text-muted", children: "Select an outlet to view reports." });
    }
    const sum = q.data?.summary;
    return (_jsxs("div", { className: "mx-auto flex w-full max-w-6xl gap-4", children: [_jsxs("aside", { className: "hidden w-44 shrink-0 flex-col gap-1 rounded-xl border border-border bg-card p-2 shadow-soft md:flex", children: [_jsx("p", { className: "px-2 py-1 text-label font-semibold uppercase tracking-wide text-muted", children: "Outlets" }), _jsx("button", { type: "button", onClick: () => setOutletParam(""), className: cn("rounded-lg px-2 py-1.5 text-left text-body transition-colors", !selectedOutletId ? "bg-accent/15 font-medium text-primary" : "text-muted hover:bg-surface"), children: "All" }), byOutlet.map((o) => (_jsx("button", { type: "button", onClick: () => setOutletParam(o.outletId), className: cn("rounded-lg px-2 py-1.5 text-left text-body transition-colors", selectedOutletId === o.outletId ? "bg-accent/15 font-medium text-primary" : "text-muted hover:bg-surface"), children: o.outletName }, o.outletId)))] }), _jsxs("div", { className: "min-w-0 flex-1 space-y-4", children: [_jsxs("div", { className: "flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "All outlets" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Merchant-wide performance across all active outlets." })] }), _jsxs("div", { className: "flex flex-wrap items-center gap-2 sm:justify-end", children: [_jsx(DateRangePicker, { value: range, onChange: setRange }), _jsx(Button, { type: "button", variant: "secondary", size: "sm", loading: exporting, onClick: () => void onExport(), children: "Export CSV" })] })] }), _jsxs("div", { className: "md:hidden", children: [_jsx("label", { className: "text-label text-muted", children: "Highlight outlet" }), _jsxs("select", { className: "mt-1 block w-full max-w-xs rounded-lg border border-border bg-card px-2 py-1.5 text-body", value: selectedOutletId, onChange: (e) => setOutletParam(e.target.value), children: [_jsx("option", { value: "", children: "All" }), byOutlet.map((o) => (_jsx("option", { value: o.outletId, children: o.outletName }, o.outletId)))] })] }), q.isLoading ?
                        _jsx("div", { className: "flex justify-center py-16", children: _jsx(Spinner, {}) })
                        : q.isError || !sum ?
                            _jsx("p", { className: "text-body text-danger", children: "Could not load report." })
                            : _jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4", children: [_jsx(MetricCard, { label: "Grand total sales", value: formatCurrency(sum.grandTotalSales) }), _jsx(MetricCard, { label: "Grand total orders", value: formatCompactInt(sum.grandTotalOrders) }), _jsx(MetricCard, { label: "Best performing outlet", value: q.data?.comparison.bestPerformingOutlet?.name ?? "—" }), _jsx(MetricCard, { label: "Active outlets", value: formatCompactInt(sum.activeOutlets) })] }), _jsx(Card, { className: "overflow-x-auto p-4 shadow-soft", children: _jsxs(Table, { columnTemplate: OUTLET_COLS, children: [_jsxs(TableRow, { header: true, children: [_jsx(TableCell, { children: "Outlet" }), _jsx(TableCell, { children: "City" }), _jsx(TableCell, { className: "text-right", children: "Orders" }), _jsx(TableCell, { className: "text-right", children: "Sales" }), _jsx(TableCell, { className: "text-right", children: "Avg order" }), _jsx(TableCell, { children: "Top item" }), _jsx(TableCell, { children: "Payments" })] }), byOutlet.map((r) => {
                                                    const isBest = r.outletId === bestId;
                                                    const isLeast = r.outletId === leastId && totalOutlets > 1;
                                                    const isPick = selectedOutletId === r.outletId;
                                                    return (_jsxs(TableRow, { className: cn(isLeast ? "bg-warning/10" : null, isPick ? "ring-1 ring-inset ring-accent/40" : null), children: [_jsxs(TableCell, { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "font-medium", children: r.outletName }), isBest ?
                                                                        _jsx(Badge, { variant: "success", className: "text-label", children: "Best" })
                                                                        : null] }), _jsx(TableCell, { className: "text-muted", children: r.city || "—" }), _jsx(TableCell, { className: "text-right", children: r.totalOrders }), _jsx(TableCell, { className: "text-right tabular-nums font-medium", children: formatCurrency(r.totalSales) }), _jsx(TableCell, { className: "text-right tabular-nums", children: formatCurrency(r.averageOrderValue) }), _jsx(TableCell, { className: "text-muted", children: r.topSellingItem ? `${r.topSellingItem.name} (${r.topSellingItem.quantity})` : "—" }), _jsx(TableCell, { children: _jsx(PaymentMixBar, { mix: r.paymentModeBreakdown }) })] }, r.outletId));
                                                })] }) }), _jsxs(Card, { className: "p-4 shadow-soft", children: [_jsx("h2", { className: "mb-2 text-heading font-semibold text-primary", children: "Daily sales by outlet" }), totalOutlets > 6 ?
                                                _jsx("p", { className: "mb-2 text-label text-muted", children: "Showing top 6 outlets by sales. All outlets remain in the table above." })
                                                : null, lineSpec.lines.length === 0 ?
                                                _jsx("p", { className: "text-body text-muted", children: "No sales in this range." })
                                                : _jsx(ReportChart, { type: "line", data: lineSpec.data, xKey: "date", lines: lineSpec.lines, yTickMoney: true })] })] })] })] }));
}
