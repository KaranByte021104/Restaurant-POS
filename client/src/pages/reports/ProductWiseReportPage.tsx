import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { ProductWiseItem, ProductWiseResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type SortKey = keyof Pick<
  ProductWiseItem,
  "itemName" | "categoryName" | "quantitySold" | "grossRevenue" | "discountGiven" | "netRevenue" | "averageSellingPrice"
>;

const COLS = "minmax(140px,1.4fr) minmax(100px,1fr) 80px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr)";

function truncate(s: string, n: number) {
  return s.length <= n ? s : `${s.slice(0, n - 1)}…`;
}

export function ProductWiseReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [view, setView] = useState<"item" | "category">("item");
  const [slowOnly, setSlowOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("quantitySold");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [exporting, setExporting] = useState(false);

  const q = useQuery({
    queryKey: outletId ? queryKeys.reports.productWise(outletId, apiParams.dateFrom, apiParams.dateTo, "quantity") : ["r", "pw", "none"],
    queryFn: async () => {
      const res = await api.get<ProductWiseResponse>("/reports/product-wise", {
        params: { ...apiParams, sortBy: "quantity" },
      });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const slowIds = useMemo(() => new Set((q.data?.slowItems ?? []).map((s) => s.menuItemId)), [q.data]);

  const baseRows: ProductWiseItem[] = useMemo(() => {
    if (!q.data) return [];
    if (view === "category") {
      return q.data.byCategory.map((c) => ({
        menuItemId: c.categoryName,
        itemName: c.categoryName,
        categoryName: "—",
        quantitySold: c.quantitySold,
        grossRevenue: c.grossRevenue,
        discountGiven: c.discountGiven,
        netRevenue: c.netRevenue,
        averageSellingPrice: c.averageSellingPrice,
      }));
    }
    let rows = q.data.byItem;
    if (slowOnly) rows = rows.filter((r) => slowIds.has(r.menuItemId));
    return rows;
  }, [q.data, view, slowOnly, slowIds]);

  const sortedRows = useMemo(() => {
    const mul = sortDir === "asc" ? 1 : -1;
    return [...baseRows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * mul;
      return String(av).localeCompare(String(bv)) * mul;
    });
  }, [baseRows, sortKey, sortDir]);

  const barData = useMemo(
    () =>
      (q.data?.topItems ?? []).map((t) => ({
        name: truncate(t.itemName, 28),
        qty: t.quantitySold,
      })),
    [q.data],
  );

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "itemName" || k === "categoryName" ? "asc" : "desc");
    }
  };

  const SortHead = ({ k, children }: { k: SortKey; children: ReactNode }) => (
    <TableCell>
      <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-primary" onClick={() => toggleSort(k)}>
        {children}
        {sortKey === k ? sortDir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" /> : null}
      </button>
    </TableCell>
  );

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv(
        "/reports/product-wise",
        `product-wise-${apiParams.dateFrom}-${apiParams.dateTo}.csv`,
        { ...apiParams, sortBy: "quantity" },
      );
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  const d = q.data;
  const totalQty = d?.byItem.reduce((s, r) => s + r.quantitySold, 0) ?? 0;
  const gross = d?.byItem.reduce((s, r) => s + r.grossRevenue, 0) ?? 0;
  const net = d?.byItem.reduce((s, r) => s + r.netRevenue, 0) ?? 0;

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
        title="Product-wise sales"
        description={d?.meta?.csvNote ?? "Sales by menu item and category."}
        dateRange={range}
        onDateRangeChange={setRange}
        onExport={onExport}
        isExporting={exporting}
      >
        {q.isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : q.isError ? (
          <p className="text-body text-danger">Could not load report.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard label="Items sold (qty)" value={formatCompactInt(totalQty)} />
              <MetricCard label="Gross revenue" value={formatCurrency(gross)} />
              <MetricCard label="Net revenue" value={formatCurrency(net)} />
              <MetricCard label="Slow-moving items" value={formatCompactInt(d?.slowItems?.length ?? 0)} />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={view === "item" ? "primary" : "secondary"}
                onClick={() => setView("item")}
              >
                By item
              </Button>
              <Button
                type="button"
                size="sm"
                variant={view === "category" ? "primary" : "secondary"}
                onClick={() => setView("category")}
              >
                By category
              </Button>
              {view === "item" ? (
                <Button
                  type="button"
                  size="sm"
                  variant={slowOnly ? "primary" : "secondary"}
                  onClick={() => setSlowOnly((v) => !v)}
                >
                  Slow movers
                </Button>
              ) : null}
            </div>

            <Card className="p-4 shadow-soft">
              <ReportChart
                type="barHorizontal"
                data={barData}
                yKey="name"
                xKey="qty"
                fill={reportChartPalette.accent}
              />
            </Card>

            <Table columnTemplate={COLS}>
              <TableRow header>
                <SortHead k="itemName">{view === "category" ? "Category" : "Item"}</SortHead>
                <SortHead k="categoryName">Category</SortHead>
                <SortHead k="quantitySold">Qty</SortHead>
                <SortHead k="grossRevenue">Gross</SortHead>
                <SortHead k="discountGiven">Discount</SortHead>
                <SortHead k="netRevenue">Net</SortHead>
                <SortHead k="averageSellingPrice">Avg price</SortHead>
              </TableRow>
              {sortedRows.map((r) => (
                <TableRow key={r.menuItemId}>
                  <TableCell className="font-medium">{r.itemName}</TableCell>
                  <TableCell className="text-muted">{r.categoryName}</TableCell>
                  <TableCell className="tabular-nums">{r.quantitySold}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.grossRevenue)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.discountGiven)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.netRevenue)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.averageSellingPrice)}</TableCell>
                </TableRow>
              ))}
            </Table>
          </>
        )}
      </ReportLayout>
    </>
  );
}

