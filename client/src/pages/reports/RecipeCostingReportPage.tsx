import { BackButton } from '../../components/ui/BackButton';
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { MetricCard } from "../../components/reports/MetricCard";
import { ReportChart, reportChartPalette } from "../../components/reports/ReportChart";
import { ReportLayout } from "../../components/reports/ReportLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { RECIPE_MARGIN_PCT_HIGH, RECIPE_MARGIN_PCT_LOW } from "../../constants/inventory";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { cn } from "../../lib/cn";
import { formatCompactInt, formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { exportReportCsv } from "../../lib/reportsExport";
import { emitToast } from "../../lib/toastBus";
import { useReportDateRange } from "../../hooks/useReportDateRange";
import { useAuthStore } from "../../stores/auth";
import type { RecipeCostingPeriodItem, RecipeCostingPeriodResponse } from "../../types/reports";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

type SortKey = keyof Pick<
  RecipeCostingPeriodItem,
  | "name"
  | "category"
  | "sellingPrice"
  | "ingredientCostPerUnit"
  | "unitsSoldInPeriod"
  | "totalRevenue"
  | "totalCostInPeriod"
  | "grossProfit"
  | "marginPercent"
>;

const COLS =
  "minmax(140px,1.3fr) minmax(100px,1fr) minmax(88px,0.9fr) minmax(100px,1fr) 80px minmax(88px,1fr) minmax(88px,1fr) minmax(88px,1fr) minmax(72px,0.8fr) 44px";

function marginPctClass(pct: number | null | undefined) {
  if (pct == null || Number.isNaN(pct)) return "text-muted";
  if (pct >= RECIPE_MARGIN_PCT_HIGH) return "text-success";
  if (pct >= RECIPE_MARGIN_PCT_LOW) return "text-warning";
  return "text-danger";
}

function barFillForMargin(row: Record<string, unknown>) {
  const pct = row.margin as number | null | undefined;
  if (pct == null || Number.isNaN(pct)) return reportChartPalette.muted;
  if (pct < RECIPE_MARGIN_PCT_LOW) return reportChartPalette.danger;
  if (pct < RECIPE_MARGIN_PCT_HIGH) return reportChartPalette.warning;
  return reportChartPalette.success;
}

export function RecipeCostingReportPage() {
  const outletId = useEffectiveOutletId();
  const { range, setRange, apiParams } = useReportDateRange();
  const [exporting, setExporting] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("marginPercent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const q = useQuery({
    queryKey:
      outletId ? queryKeys.reports.recipeCostingPeriod(outletId, apiParams.dateFrom, apiParams.dateTo) : ["r", "rcp", "none"],
    queryFn: async () => {
      const res = await api.get<RecipeCostingPeriodResponse>("/reports/recipe-costing", { params: apiParams });
      return res.data;
    },
    enabled: Boolean(outletId),
  });

  const sortedItems = useMemo(() => {
    const rows = [...(q.data?.items ?? [])];
    const mul = sortDir === "asc" ? 1 : -1;
    return rows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * mul;
      return String(av).localeCompare(String(bv)) * mul;
    });
  }, [q.data?.items, sortKey, sortDir]);

  const marginBarData = useMemo(() => {
    const rows = [...(q.data?.items ?? [])].sort((a, b) => {
      const am = a.marginPercent ?? -1;
      const bm = b.marginPercent ?? -1;
      return am - bm;
    });
    return rows.map((r) => ({
      name: r.name.length > 32 ? `${r.name.slice(0, 31)}…` : r.name,
      margin: r.marginPercent ?? 0,
      _full: r,
    }));
  }, [q.data?.items]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "name" || k === "category" ? "asc" : "desc");
    }
  };

  const SortHead = ({ k, children }: { k: SortKey; children: ReactNode }) => (
    <TableCell>
      <button
        type="button"
        className="inline-flex items-center gap-1 font-semibold hover:text-primary"
        onClick={() => toggleSort(k)}
      >
        {children}
        {sortKey === k ?
          sortDir === "asc" ?
            <ArrowUp className="h-3.5 w-3.5" />
          : <ArrowDown className="h-3.5 w-3.5" />
        : null}
      </button>
    </TableCell>
  );

  const onExport = async () => {
    if (!outletId) return;
    setExporting(true);
    try {
      await exportReportCsv(
        "/reports/recipe-costing",
        `recipe-costing-${apiParams.dateFrom}-${apiParams.dateTo}.csv`,
        apiParams,
      );
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const openRecipe = (menuItemId: string) => {
    const url = `${window.location.origin}/app/inventory/recipe-costing?item=${encodeURIComponent(menuItemId)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to view reports.</p>;
  }

  const sum = q.data?.summary;
  const overallMargin = sum?.overallMarginPercent;

  return (
    <>
      <BackButton fallback="/app/reports" label="Back to Reports" />
      <ReportLayout
      title="Recipe costing"
      description="Margin and cost for menu items with a BOM over the selected period."
      dateRange={range}
      onDateRangeChange={setRange}
      onExport={onExport}
      isExporting={exporting}
    >
      {q.isLoading ?
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      : q.isError || !sum ?
        <p className="text-body text-danger">Could not load report.</p>
      : <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total revenue (BOM items)" value={formatCurrency(sum.totalRevenue)} />
            <MetricCard label="Total ingredient cost" value={formatCurrency(sum.totalIngredientCost)} />
            <MetricCard label="Gross profit" value={formatCurrency(sum.grossProfit)} />
            <MetricCard
              label="Overall margin %"
              value={overallMargin != null ? `${overallMargin.toFixed(1)}%` : "—"}
              valueClassName={marginPctClass(overallMargin)}
            />
          </div>

          <Card className="p-4 shadow-soft">
            <h2 className="mb-2 text-heading font-semibold text-primary">Margin % by item (lowest first)</h2>
            <ReportChart
              type="barHorizontal"
              data={marginBarData}
              yKey="name"
              xKey="margin"
              fill={reportChartPalette.muted}
              getBarFill={barFillForMargin}
            />
          </Card>

          <Card className="p-4 shadow-soft">
            <Table columnTemplate={COLS}>
              <TableRow header>
                <SortHead k="name">Item</SortHead>
                <SortHead k="category">Category</SortHead>
                <SortHead k="sellingPrice">Price</SortHead>
                <SortHead k="ingredientCostPerUnit">Cost / unit</SortHead>
                <SortHead k="unitsSoldInPeriod">Sold</SortHead>
                <SortHead k="totalRevenue">Revenue</SortHead>
                <SortHead k="totalCostInPeriod">Cost</SortHead>
                <SortHead k="grossProfit">Profit</SortHead>
                <SortHead k="marginPercent">Margin %</SortHead>
                <TableCell className="text-center" />
              </TableRow>
              {sortedItems.map((r) => (
                <TableRow key={r.menuItemId}>
                  <TableCell>{r.name}</TableCell>
                  <TableCell className="text-muted">{r.category ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.sellingPrice)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.ingredientCostPerUnit)}</TableCell>
                  <TableCell className="text-right">{formatCompactInt(r.unitsSoldInPeriod)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.totalRevenue)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.totalCostInPeriod)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(r.grossProfit)}</TableCell>
                  <TableCell className={cn("text-right font-medium tabular-nums", marginPctClass(r.marginPercent))}>
                    {r.marginPercent != null ? `${r.marginPercent.toFixed(1)}%` : "—"}
                  </TableCell>
                  <TableCell className="flex items-center justify-center px-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title="View recipe"
                      onClick={() => openRecipe(r.menuItemId)}
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
            <p className="mt-3 text-label text-muted">
              Ingredient costs are based on most recent batch unit cost and may not reflect current market prices.
            </p>
          </Card>
        </>
      }
    </ReportLayout>
  </>
  );
}
