import { useQuery } from "@tanstack/react-query";
import { Check, CheckCircle2, Circle } from "lucide-react";
import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { Card } from "../ui/Card";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { useAuthStore } from "../../stores/auth";

const DISMISS_KEY = "pos-onboarding-complete-dismissed-at";
const TWENTY_FOUR_H_MS = 24 * 60 * 60 * 1000;

type ChecklistItem = {
  id: string;
  label: string;
  done: boolean;
};

type OnboardingStatusDto = {
  completionPercentage: number;
  checklist: ChecklistItem[];
};

function checklistHref(id: string): string {
  switch (id) {
    case "merchant_credentials":
      return "/app/settings/shop";
    case "outlet_and_register":
      return "/app/settings/outlets";
    case "onboarding_phase_3":
      return "/onboarding";
    case "menu_configured":
      return "/app/products";
    case "tax_configured":
      return "/app/settings/taxes";
    case "shift_opened_once":
      return "/app/settings/registers";
    default:
      return "/app/settings/shop";
  }
}

export function OnboardingChecklistWidget() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const q = useQuery({
    queryKey: ["auth", "merchant-onboarding-status"] as const,
    queryFn: async () => {
      const res = await api.get<OnboardingStatusDto>("/auth/merchant/onboarding-status");
      return res.data;
    },
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const allDone = useMemo(() => q.data?.checklist.every((c) => c.done), [q.data?.checklist]);

  const completePhase = useMemo(() => {
    if (!allDone || !q.data) return "incomplete" as const;
    try {
      const raw = localStorage.getItem(DISMISS_KEY);
      if (!raw) return "congrats" as const;
      const t = Number(raw);
      if (!Number.isFinite(t)) return "congrats" as const;
      if (Date.now() - t >= TWENTY_FOUR_H_MS) return "hidden" as const;
      return "congrats" as const;
    } catch {
      return "congrats" as const;
    }
  }, [allDone, q.data]);

  useEffect(() => {
    if (allDone && q.isSuccess) {
      try {
        if (!localStorage.getItem(DISMISS_KEY)) {
          localStorage.setItem(DISMISS_KEY, String(Date.now()));
        }
      } catch {
        /* ignore */
      }
    }
  }, [allDone, q.isSuccess]);

  if (!isAuthenticated) return null;
  if (q.isLoading) return null;
  if (q.isError) {
    return (
      <Card>
        <p className="text-body text-danger">{getApiErrorMessage(q.error)}</p>
      </Card>
    );
  }
  if (!q.data) return null;
  if (completePhase === "hidden") return null;

  if (allDone && completePhase === "congrats") {
    return (
      <Card className="border-emerald-500/30 bg-emerald-500/5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-600" strokeWidth={1.75} />
          <div>
            <p className="text-heading font-semibold text-primary">Your POS is fully configured!</p>
            <p className="mt-1 text-body text-muted">Great work — you&apos;re ready for service.</p>
          </div>
        </div>
      </Card>
    );
  }

  const pct = q.data.completionPercentage;

  return (
    <Card>
      <p className="text-label font-medium text-primary">Setup checklist</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-border">
        <div
          className="h-full rounded-full bg-accent transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-2 text-label text-muted">{pct}% complete</p>
      <ul className="mt-4 space-y-2">
        {q.data.checklist.map((item) => (
          <li key={item.id} className="flex items-start gap-2 text-body">
            {item.done ? (
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" strokeWidth={2.5} />
            ) : (
              <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.5} />
            )}
            {item.done ? (
              <span className="text-primary">{item.label}</span>
            ) : (
              <Link to={checklistHref(item.id)} className="text-accent underline-offset-2 hover:underline">
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
