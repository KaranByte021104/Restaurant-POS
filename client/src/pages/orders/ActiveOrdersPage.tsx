import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Bike, ChevronDown, ChevronRight, ShoppingBag, Table } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Spinner } from "../../components/ui/Spinner";
import { usePermissionsQuery } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { sortActiveOrdersAsc } from "../../lib/orderActiveRow";
import { queryKeys } from "../../lib/queryKeys";
import { useAuthStore } from "../../stores/auth";
import type { ActiveOrderRow } from "../../types/orders";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";

function statusLabel(status: string) {
  return status.replace(/_/g, " ");
}

function serviceIcon(mode: ActiveOrderRow["serviceMode"]) {
  if (mode === "dine_in") return Table;
  if (mode === "takeaway") return ShoppingBag;
  return Bike;
}

function rowContextLabel(row: ActiveOrderRow) {
  if (row.serviceMode === "dine_in") return row.tableName ?? "Table";
  if (row.serviceMode === "takeaway") return "Takeaway";
  return "Delivery";
}

function badgeVariant(status: string): "neutral" | "success" | "warning" {
  if (status === "ready" || status === "served") return "success";
  if (status === "preparing" || status === "sent_to_kitchen") return "warning";
  return "neutral";
}

/** Matches server `FINALISABLE_STATUSES` — orders that can open the billing screen. */
function canBillFromActiveList(status: string): boolean {
  return (
    status === "sent_to_kitchen" ||
    status === "preparing" ||
    status === "ready" ||
    status === "served"
  );
}

export function ActiveOrdersPage() {
  const navigate = useNavigate();
  const outletId = useEffectiveOutletId();
  const permQ = usePermissionsQuery();
  const canTakeOrders = permQ.role === "owner" || (permQ.isSuccess && permQ.check("canTakeOrders"));
  const [activeOpen, setActiveOpen] = useState(true);
  const [holdOpen, setHoldOpen] = useState(true);

  const activeQuery = useQuery({
    queryKey: outletId ? queryKeys.orders.active(outletId) : ["orders", "active", "none"],
    queryFn: async () => {
      const res = await api.get<ActiveOrderRow[]>("/orders/active");
      return sortActiveOrdersAsc(res.data);
    },
    enabled: Boolean(outletId && canTakeOrders),
  });

  const { onHold, active } = useMemo(() => {
    const rows = activeQuery.data ?? [];
    return {
      onHold: rows.filter((r) => r.isOnHold),
      active: rows.filter((r) => !r.isOnHold),
    };
  }, [activeQuery.data]);

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to continue.</p>;
  }

  if (permQ.isPending) {
    return (
      <div className="flex items-center gap-2 text-body text-muted">
        <Spinner className="h-5 w-5" />
        Checking permissions…
      </div>
    );
  }

  if (permQ.isError) {
    return <p className="text-body text-danger">Could not load permissions. Try refreshing the page.</p>;
  }

  if (!canTakeOrders) {
    return <p className="text-body text-muted">You don&apos;t have permission to view active orders.</p>;
  }

  const renderCard = (row: ActiveOrderRow) => {
    const Icon = serviceIcon(row.serviceMode);
    const showBill = canBillFromActiveList(row.status);
    return (
      <div
        key={row.id}
        className="flex w-full items-stretch gap-2 rounded-xl border border-border bg-card p-3 transition-colors hover:border-accent/40 sm:p-4"
      >
        <button
          type="button"
          onClick={() => navigate(`/app/orders/${row.id}`)}
          className="flex min-w-0 flex-1 gap-3 text-left"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-muted">
            <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-primary">{rowContextLabel(row)}</span>
              <Badge variant={badgeVariant(row.status)}>{statusLabel(row.status)}</Badge>
              {row.isOnHold ? (
                <Badge variant="warning" className="uppercase">
                  Hold
                </Badge>
              ) : null}
            </div>
            <p className="mt-1 text-label text-muted">
              #{row.invoiceNumber} · {row.itemCount} items · {row.totalAmount.toFixed(2)} ·{" "}
              {row.staffName ?? "—"} · {formatDistanceToNow(parseISO(row.createdAt), { addSuffix: true })}
            </p>
          </div>
        </button>
        {showBill ? (
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="shrink-0 self-center"
            onClick={() => navigate(`/app/orders/${row.id}/bill`)}
          >
            Bill
          </Button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-title font-semibold text-primary">Active orders</h1>
        <Button type="button" variant="secondary" size="sm" onClick={() => navigate("/app/orders")}>
          Floor plan
        </Button>
      </div>

      {activeQuery.isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : activeQuery.isError ? (
        <p className="text-body text-danger">Could not load active orders.</p>
      ) : (
        <>
          <section>
            <button
              type="button"
              className="mb-2 flex w-full items-center gap-2 text-left text-heading font-semibold text-primary"
              onClick={() => setActiveOpen((o) => !o)}
            >
              {activeOpen ? (
                <ChevronDown className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <ChevronRight className="h-5 w-5" strokeWidth={1.75} />
              )}
              Active orders
              <Badge variant="neutral">{active.length}</Badge>
            </button>
            {activeOpen ? (
              <div className="space-y-2">
                {active.length ? active.map(renderCard) : <p className="text-body text-muted">No active orders.</p>}
              </div>
            ) : null}
          </section>

          <section>
            <button
              type="button"
              className="mb-2 flex w-full items-center gap-2 text-left text-heading font-semibold text-primary"
              onClick={() => setHoldOpen((o) => !o)}
            >
              {holdOpen ? (
                <ChevronDown className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <ChevronRight className="h-5 w-5" strokeWidth={1.75} />
              )}
              On hold
              <Badge variant="neutral">{onHold.length}</Badge>
            </button>
            {holdOpen ? (
              <div className="space-y-2">{onHold.length ? onHold.map(renderCard) : <p className="text-body text-muted">None</p>}</div>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
