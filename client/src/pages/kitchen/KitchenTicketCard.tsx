import { Bike, ShoppingBag, Table } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "../../components/ui/Button";
import type { KitchenTicket } from "./kitchenTypes";
import { courseLabel, elapsedLabel } from "./kitchenQueueUtils";

function ServiceIcon({ mode }: { mode: string }) {
  if (mode === "takeaway") return <ShoppingBag className="h-6 w-6 shrink-0" strokeWidth={2} aria-hidden />;
  if (mode === "delivery") return <Bike className="h-6 w-6 shrink-0" strokeWidth={2} aria-hidden />;
  return <Table className="h-6 w-6 shrink-0" strokeWidth={2} aria-hidden />;
}

function statusBandClass(status: string): string {
  if (status === "received") return "border-t-[6px] border-blue-600 bg-blue-50";
  if (status === "preparing" || status === "partially_ready") return "border-t-[6px] border-amber-500 bg-amber-50";
  if (status === "ready") return "border-t-[6px] border-emerald-600 bg-emerald-50";
  return "border-t-[6px] border-[hsl(var(--border))] bg-[hsl(var(--card))]";
}

type Props = {
  ticket: KitchenTicket;
  nowMs: number;
  forceUrgent?: boolean;
  isExiting?: boolean;
  exitReason?: string;
  isEntering?: boolean;
  recallBanner?: boolean;
  busyItemId: string | null;
  onPrimeAudio: () => void;
  onItemTap: (orderItemId: string, currentStatus: string) => void;
  onStart: () => void;
  onBump: () => void;
  startLoading?: boolean;
  bumpLoading?: boolean;
};

export function KitchenTicketCard({
  ticket,
  nowMs,
  forceUrgent,
  isExiting,
  exitReason,
  isEntering,
  recallBanner,
  busyItemId,
  onPrimeAudio,
  onItemTap,
  onStart,
  onBump,
  startLoading,
  bumpLoading,
}: Props) {
  const urgent = Boolean(ticket.isUrgent || forceUrgent);
  const elapsed = elapsedLabel(ticket.receivedAt, nowMs);

  return (
    <article
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-[var(--shadow-soft)]",
        statusBandClass(ticket.status),
        isExiting && (exitReason === "order_completed" ? "animate-kds-card-exit-fast" : "animate-kds-card-exit"),
        isEntering && "animate-kds-card-enter",
      )}
    >
      {recallBanner ? (
        <div className="bg-amber-100 px-3 py-2 text-center text-base font-semibold text-amber-950">
          Recalled — check order
        </div>
      ) : null}
      <header className="flex items-start gap-3 px-4 pb-3 pt-4 text-[hsl(var(--text-primary))]">
        <span className="text-[hsl(var(--accent))]">
          <ServiceIcon mode={ticket.serviceMode} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-2xl font-bold leading-tight text-[hsl(var(--text-primary))]">
            {ticket.tableNameOrMode}
          </h2>
          <p
            className={cn(
              "mt-1 font-mono text-xl font-semibold tabular-nums",
              urgent ? "kds-urgent-pulse text-red-600" : "text-[hsl(var(--text-muted))]",
            )}
          >
            {elapsed}
          </p>
        </div>
      </header>

      <ul className="flex flex-1 flex-col gap-1 border-t border-[hsl(var(--border))] px-2 py-2">
        {ticket.items.map((it) => {
          const cl = courseLabel(it.course);
          const ready = it.status === "ready" || it.status === "served";
          return (
            <li key={it.orderItemId}>
              <button
                type="button"
                disabled={busyItemId === it.orderItemId}
                onClick={() => {
                  onPrimeAudio();
                  onItemTap(it.orderItemId, it.status);
                }}
                className={cn(
                  "flex w-full min-h-[48px] items-start gap-3 rounded-xl px-3 py-2 text-left transition-opacity",
                  "hover:bg-[hsl(var(--surface))] active:bg-black/[0.04]",
                  busyItemId === it.orderItemId && "opacity-50",
                )}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--accent))] text-lg font-bold text-white">
                  {it.quantity}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {cl ? (
                      <span className="rounded-full bg-[hsl(var(--border))] px-2 py-0.5 text-xs font-semibold uppercase text-[hsl(var(--text-muted))]">
                        {cl}
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "text-lg font-semibold text-[hsl(var(--text-primary))]",
                        ready && "line-through opacity-60",
                      )}
                    >
                      {it.name}
                    </span>
                  </div>
                  {it.variantName ? (
                    <p className="mt-0.5 text-sm text-[hsl(var(--text-muted))]">{it.variantName}</p>
                  ) : null}
                  {it.addonNames.length ? (
                    <p className="mt-0.5 text-xs text-[hsl(var(--text-muted))]">{it.addonNames.join(", ")}</p>
                  ) : null}
                  {it.notes?.trim() ? (
                    <p className="mt-2 rounded-lg bg-amber-100 px-2 py-1.5 text-sm text-amber-950">{it.notes}</p>
                  ) : null}
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      <footer className="mt-auto flex flex-col gap-2 border-t border-[hsl(var(--border))] p-3">
        {ticket.status === "received" ? (
          <Button
            type="button"
            size="md"
            className="h-14 w-full text-lg"
            loading={startLoading}
            onClick={() => {
              onPrimeAudio();
              onStart();
            }}
          >
            Start
          </Button>
        ) : null}
        {ticket.status === "ready" ? (
          <Button
            type="button"
            size="md"
            className="h-14 w-full text-lg"
            loading={bumpLoading}
            onClick={() => {
              onPrimeAudio();
              onBump();
            }}
          >
            Bump
          </Button>
        ) : null}
      </footer>
    </article>
  );
}
