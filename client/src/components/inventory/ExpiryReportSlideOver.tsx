import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { Link } from "react-router-dom";
import { SlideOver } from "../ui/SlideOver";
import { Spinner } from "../ui/Spinner";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { formatCurrency } from "../../lib/format";
import { queryKeys } from "../../lib/queryKeys";
import { cn } from "../../lib/cn";
import type { ExpiryReportResponse, InventoryItemRow } from "../../types/inventory";

type Props = {
  outletId: string;
  isOpen: boolean;
  onClose: () => void;
};

function batchRowTone(
  expiryDate: string,
  now: Date,
  alertDaysByItem: Map<string, number>,
  inventoryItemId: string,
): "danger" | "warning" | "neutral" {
  const exp = parseISO(expiryDate);
  if (exp < now) return "danger";
  const days = differenceInCalendarDays(exp, now);
  const alertDays = alertDaysByItem.get(inventoryItemId) ?? 7;
  if (days <= alertDays) return "warning";
  return "neutral";
}

export function ExpiryReportSlideOver({ outletId, isOpen, onClose }: Props) {
  const reportQuery = useQuery({
    queryKey: queryKeys.inventory.expiryReport(outletId),
    queryFn: async () => {
      const res = await api.get<ExpiryReportResponse>("/inventory/expiry-report");
      return res.data;
    },
    enabled: Boolean(isOpen && outletId),
  });

  const itemsQuery = useQuery({
    queryKey: queryKeys.inventory.items(outletId),
    queryFn: async () => {
      const res = await api.get<InventoryItemRow[]>("/inventory/items");
      return res.data;
    },
    enabled: Boolean(isOpen && outletId),
  });

  const alertDaysByItem = new Map((itemsQuery.data ?? []).map((i) => [i.id, i.expiryAlertDays]));
  const now = new Date();

  return (
    <SlideOver isOpen={isOpen} onClose={onClose} title="Expiry report (30 days)" className="max-w-2xl">
      {reportQuery.isLoading || itemsQuery.isLoading ? (
        <Spinner />
      ) : reportQuery.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(reportQuery.error)}</p>
      ) : (
        <div className="space-y-6">
          <p className="text-body text-muted">
            Batches expiring within {reportQuery.data?.horizonDays ?? 30} days of{" "}
            {reportQuery.data?.asOf ? format(parseISO(reportQuery.data.asOf), "dd MMM yyyy HH:mm") : "—"}.
          </p>
          {(reportQuery.data?.items?.length ?? 0) === 0 ? (
            <p className="text-body text-muted">No batches in the expiry window.</p>
          ) : (
            reportQuery.data!.items.map((grp) => (
              <section key={grp.inventoryItemId} className="rounded-xl border border-border bg-surface/40 p-4">
                <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-body font-semibold text-primary">{grp.itemName}</h3>
                  <span className="text-label text-muted">
                    Qty at risk: <span className="font-medium text-primary">{grp.quantityAtRisk}</span>
                    {" · "}
                    Exposure:{" "}
                    <span className="font-medium text-primary">{formatCurrency(grp.estimatedCostExposure)}</span>
                  </span>
                </header>
                <ul className="space-y-2">
                  {grp.batches.map((b) => {
                    const tone = batchRowTone(b.expiryDate, now, alertDaysByItem, grp.inventoryItemId);
                    const expired = parseISO(b.expiryDate) < now;
                    return (
                      <li
                        key={b.batchId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-body"
                      >
                        <div>
                          <span
                            className={cn(
                              "font-medium",
                              tone === "danger" && "text-danger",
                              tone === "warning" && "text-warning",
                              tone === "neutral" && "text-primary",
                            )}
                          >
                            {format(parseISO(b.expiryDate), "dd MMM yyyy")}
                          </span>
                          <span className="ml-2 text-muted">
                            Qty {b.quantityRemaining} · {formatCurrency(b.unitCost)} →{" "}
                            {formatCurrency(b.lineExposure)}
                          </span>
                        </div>
                        {expired ? (
                          <Link
                            to="/app/inventory/wastage"
                            state={{
                              wastagePrefill: {
                                inventoryItemId: grp.inventoryItemId,
                                quantity: b.quantityRemaining,
                              },
                            }}
                            className="text-label font-medium text-accent underline-offset-2 hover:underline"
                          >
                            Log wastage
                          </Link>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      )}
    </SlideOver>
  );
}
