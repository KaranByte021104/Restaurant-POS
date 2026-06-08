import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/queryKeys";
import { useAuthStore, savePinOutletRef } from "../../stores/auth";
import { Card } from "../../components/ui/Card";
import { PhaseAccountFields } from "./PhaseAccountFields";
import { PhaseOutletFields } from "./PhaseOutletFields";
import { PhaseBusinessFields } from "./PhaseBusinessFields";

const steps = ["Account", "Outlet", "Business"] as const;

export function OnboardingWizard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accessToken, user, setAuth } = useAuthStore();
  const [uiStep, setUiStep] = useState(0);

  useEffect(() => {
    if (user?.role && user.role !== "owner") {
      navigate("/app/dashboard", { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (!accessToken || !user) {
      setUiStep(0);
      return;
    }
    if (user.onboarding_phase === 3) {
      navigate("/app/dashboard", { replace: true });
      return;
    }
    if (user.onboarding_phase === 2) setUiStep(2);
    else if (user.onboarding_phase === 1) setUiStep(1);
  }, [accessToken, user, navigate]);

  const registerMutation = useMutation({
    mutationFn: async (body: Record<string, string>) => {
      const res = await api.post("/auth/merchant/register", body);
      return res.data as {
        accessToken: string;
        refreshToken: string;
        user: Record<string, unknown>;
      };
    },
    onSuccess: (data, variables) => {
      setAuth({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        userJwt: data.user,
        name: variables.business_name,
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.auth.root });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });
      setUiStep(1);
    },
  });

  const onboardingMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await api.patch("/auth/merchant/onboarding", body);
      return res.data as {
        onboardingPhase: number;
        accessToken: string;
        refreshToken: string;
        user: Record<string, unknown>;
      };
    },
    onSuccess: (data, variables) => {
      setAuth({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        userJwt: data.user,
        outletName:
          typeof variables.outlet_name === "string"
            ? variables.outlet_name
            : useAuthStore.getState().outletName,
      });

      if (data.onboardingPhase === 2 && typeof variables.outlet_name === "string") {
        const oid = (data.user as { outlet_id?: string | null }).outlet_id;
        if (oid) savePinOutletRef({ id: oid, name: variables.outlet_name });
      }

      queryClient.invalidateQueries({ queryKey: queryKeys.auth.root });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });

      if (data.onboardingPhase >= 3) {
        navigate("/app/dashboard");
      } else {
        setUiStep(2);
      }
    },
  });

  return (
    <div className="relative flex min-h-screen min-w-[1024px] items-center justify-center bg-surface p-6">
      <Link
        to="/login"
        className="absolute left-6 top-6 text-body text-muted hover:text-accent transition-colors"
      >
        ← Back to Login
      </Link>
      <Card className="w-full max-w-lg transition-opacity duration-300 ease-out">
        <div className="mb-6 flex justify-center gap-2">
          {steps.map((label, i) => (
            <div key={label} className="flex items-center gap-2">
              <span
                className={
                  i === uiStep
                    ? "flex h-8 w-8 items-center justify-center rounded-full bg-accent text-label font-semibold text-white"
                    : "flex h-8 w-8 items-center justify-center rounded-full border border-border text-label text-muted"
                }
              >
                {i + 1}
              </span>
              {i < steps.length - 1 ? <span className="h-px w-6 bg-border" /> : null}
            </div>
          ))}
        </div>

        {uiStep === 0 ? (
          <PhaseAccountFields
            loading={registerMutation.isPending}
            errorMessage={registerMutation.isError ? "Could not create account. Try a different email." : undefined}
            onSubmit={(values) =>
              registerMutation.mutate({
                business_name: values.business_name,
                email: values.email,
                phone: values.phone,
                password: values.password,
              })
            }
          />
        ) : null}

        {uiStep === 1 ? (
          <PhaseOutletFields
            loading={onboardingMutation.isPending}
            errorMessage={
              onboardingMutation.isError ? "Could not save outlet. Check fields and try again." : undefined
            }
            onBack={() => setUiStep(0)}
            onSubmit={(values) => onboardingMutation.mutate(values)}
          />
        ) : null}

        {uiStep === 2 ? (
          <PhaseBusinessFields
            loading={onboardingMutation.isPending}
            errorMessage={
              onboardingMutation.isError ? "Could not save business details. Try again." : undefined
            }
            onBack={() => setUiStep(1)}
            onSubmit={(values) => onboardingMutation.mutate(values)}
          />
        ) : null}
      </Card>
    </div>
  );
}
