import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { queryKeys } from "../lib/queryKeys";
import { loadPinOutletRef, savePinOutletRef, useAuthStore } from "../stores/auth";
import { Card } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { Button } from "../components/ui/Button";
import { PinPad } from "../components/ui/PinPad";
import { Spinner } from "../components/ui/Spinner";

const passwordSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

type PasswordForm = z.infer<typeof passwordSchema>;

const uuidOk = (s: string) => z.string().uuid().safeParse(s).success;

type PinRoleRow = { role: string; label: string };

type PinSetAuth = (payload: {
  accessToken: string;
  refreshToken: string;
  userJwt: Record<string, unknown>;
  name?: string;
}) => void;

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [mode, setMode] = useState<"password" | "pin">(() =>
    searchParams.get("mode") === "pin" ? "pin" : "password",
  );
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const el = window.electron;
    if (!el?.getApiUrl) return;
    void el.getApiUrl().then((url) => {
      if (!(url ?? "").trim()) {
        void navigate("/setup", { replace: true });
      }
    });
  }, [navigate]);

  useEffect(() => {
    if (searchParams.get("mode") === "pin") setMode("pin");
  }, [searchParams]);

  useEffect(() => {
    setShowPassword(false);
  }, [mode]);

  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PasswordForm>({ resolver: zodResolver(passwordSchema), mode: "onBlur" });

  const passwordMutation = useMutation({
    mutationFn: async (body: PasswordForm) => {
      const res = await api.post("/auth/login", body);
      return res.data as {
        accessToken: string;
        refreshToken: string;
        user: Record<string, unknown>;
        name?: string;
      };
    },
    onSuccess: (data) => {
      setFormError(null);
      const oid = data.user.outlet_id;
      if (oid != null && String(oid)) {
        const idStr = String(oid);
        const prev = loadPinOutletRef();
        savePinOutletRef({ id: idStr, name: prev?.id === idStr ? prev.name : "Outlet" });
      }
      setAuth({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        userJwt: data.user,
        name: data.name,
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.auth.root });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });
      const phase = data.user.onboarding_phase as number | undefined;
      if (phase !== undefined && phase < 3) {
        navigate("/onboarding");
      } else {
        navigate("/app/dashboard");
      }
    },
    onError: (err: unknown) => {
      if (isAxiosError(err)) {
        const status = err.response?.status;
        const msg =
          err.response?.data && typeof err.response.data === "object" && "message" in err.response.data
            ? String((err.response.data as { message?: unknown }).message ?? "")
            : "";
        if (status === 403) {
          setFormError("Invalid email or password.");
          return;
        }
        if (status === 503 && msg) {
          setFormError(msg);
          return;
        }
        if (msg) {
          setFormError(msg);
          return;
        }
      }
      setFormError("Something went wrong. Please try again.");
    },
  });

  return (
    <div className="flex min-h-screen min-w-[1024px] items-center justify-center bg-surface p-6">
      <Card className="w-full max-w-md">
        <h1 className="mb-6 text-center text-title font-semibold text-primary">Restaurant POS</h1>

        <div className="mb-6 flex rounded-lg border border-border bg-surface p-1">
          <button
            type="button"
            className={cn(
              "flex-1 rounded-md py-2.5 text-label font-medium transition-colors",
              mode === "password" ? "bg-accent text-white shadow-sm" : "text-muted hover:text-primary",
            )}
            onClick={() => setMode("password")}
          >
            Password login
          </button>
          <button
            type="button"
            className={cn(
              "flex-1 rounded-md py-2.5 text-label font-medium transition-colors",
              mode === "pin" ? "bg-accent text-white shadow-sm" : "text-muted hover:text-primary",
            )}
            onClick={() => setMode("pin")}
          >
            PIN login
          </button>
        </div>

        {mode === "password" ? (
          <>
            <form className="flex flex-col gap-4" onSubmit={handleSubmit((v) => passwordMutation.mutate(v))}>
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                {...register("email")}
                error={errors.email?.message}
              />
              <div className="flex flex-col gap-1">
                <label className="text-label uppercase tracking-wide text-muted" htmlFor="login-password">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    className="h-9 w-full rounded-lg border bg-card px-3 pr-10 text-body text-primary shadow-none outline-none transition-shadow placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    {...register("password")}
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-primary"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password?.message ? <p className="text-label text-danger">{errors.password.message}</p> : null}
              </div>
              {formError ? <p className="text-body text-danger">{formError}</p> : null}
              <Button type="submit" className="w-full" loading={passwordMutation.isPending}>
                Sign in
              </Button>
            </form>
            <p className="mt-4 text-center text-body text-muted">
              New merchant?{" "}
              <Link to="/onboarding" className="text-accent underline-offset-2 hover:underline">
                Start onboarding
              </Link>
            </p>
          </>
        ) : (
          <PinLoginSection
            onSwitchToPassword={() => setMode("password")}
            onAuthed={() => {
              queryClient.invalidateQueries({ queryKey: queryKeys.auth.root });
              queryClient.invalidateQueries({ queryKey: queryKeys.settings.permissions.all });
              navigate("/app/dashboard");
            }}
            setAuth={setAuth}
          />
        )}
      </Card>
    </div>
  );
}

function resolvePinOutletId(searchParams: URLSearchParams): string {
  const q = searchParams.get("outletId");
  if (q && uuidOk(q)) return q;
  const envRaw = import.meta.env.VITE_PIN_LOGIN_OUTLET_ID;
  const env = typeof envRaw === "string" ? envRaw.trim() : "";
  if (env && uuidOk(env)) return env;
  const stored = loadPinOutletRef();
  if (stored?.id && uuidOk(stored.id)) return stored.id;
  return "";
}

function PinLoginSection({
  onSwitchToPassword,
  onAuthed,
  setAuth,
}: {
  onSwitchToPassword: () => void;
  onAuthed: () => void;
  setAuth: PinSetAuth;
}) {
  const [searchParams] = useSearchParams();
  const outletId = resolvePinOutletId(searchParams);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [shake, setShake] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedRole(null);
    setPin("");
    setPinError(null);
  }, [outletId]);

  const rolesQuery = useQuery({
    queryKey: queryKeys.auth.pinRoles(outletId),
    queryFn: async () => {
      const res = await api.get<PinRoleRow[]>("/auth/pin-roles", { params: { outlet_id: outletId } });
      return res.data;
    },
    enabled: uuidOk(outletId),
  });

  const pinMutation = useMutation({
    mutationFn: async () => {
      if (!selectedRole) throw new Error("No role selected");
      const res = await api.post("/auth/pin-login", {
        outlet_id: outletId,
        pin,
        role: selectedRole,
      });
      return res.data as {
        accessToken: string;
        refreshToken: string;
        user: Record<string, unknown>;
        name?: string;
      };
    },
    onSuccess: (data) => {
      setPinError(null);
      const prev = loadPinOutletRef();
      savePinOutletRef({ id: outletId, name: prev?.id === outletId ? prev.name : "Outlet" });
      setAuth({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        userJwt: data.user,
        name: data.name,
      });
      onAuthed();
    },
    onError: (err: unknown) => {
      setPin("");
      setShake(true);
      window.setTimeout(() => setShake(false), 450);
      if (isAxiosError(err) && err.response?.status === 403) {
        setPinError("Wrong PIN for this role.");
        return;
      }
      if (isAxiosError(err)) {
        const msg =
          err.response?.data && typeof err.response.data === "object" && "message" in err.response.data
            ? String((err.response.data as { message?: unknown }).message ?? "")
            : "";
        if (msg) {
          setPinError(msg);
          return;
        }
      }
      setPinError("Something went wrong. Try again.");
    },
  });

  const canSubmitPin = pin.length === 4 && outletId.length > 0 && selectedRole !== null;
  const masked = useMemo(() => "●".repeat(pin.length), [pin.length]);

  const goBackToRoles = () => {
    setSelectedRole(null);
    setPin("");
    setPinError(null);
  };

  return (
    <div className="flex flex-col gap-4">
      {!uuidOk(outletId) ? (
        <p className="text-body text-muted">
          PIN login is not set up on this device yet. Sign in with password once (after onboarding), or ask your admin to
          configure this terminal.
        </p>
      ) : rolesQuery.isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner size="md" />
        </div>
      ) : rolesQuery.isError ? (
        <p className="text-body text-danger">
          {isAxiosError(rolesQuery.error) && rolesQuery.error.response?.status === 404
            ? "This outlet could not be found. Use password login or contact your admin."
            : "Could not load roles."}
        </p>
      ) : selectedRole === null ? (
        <>
          <p className="text-body font-medium text-primary">Select your role to continue.</p>
          <ul className="flex flex-col gap-2">
            {(rolesQuery.data ?? []).map((r) => (
              <li key={r.role}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRole(r.role);
                    setPinError(null);
                  }}
                  className="w-full rounded-xl border border-border bg-card px-4 py-3 text-left font-semibold text-primary transition-colors hover:bg-surface"
                >
                  {r.label}
                </button>
              </li>
            ))}
          </ul>
          {(rolesQuery.data?.length ?? 0) === 0 ? (
            <p className="text-body text-muted">No roles with a PIN set for this outlet. Ask a manager.</p>
          ) : null}
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-body text-primary">Enter your PIN</p>
            <Button type="button" variant="ghost" size="sm" onClick={goBackToRoles}>
              Change role
            </Button>
          </div>
          <div
            className={cn(
              "rounded-lg border border-border bg-card px-3 py-2 text-center text-body tracking-widest transition-transform",
              shake ? "animate-shake border-danger" : "",
            )}
          >
            {masked.padEnd(4, "○")}
          </div>
          {pinError ? <p className="text-body text-danger">{pinError}</p> : null}
          <div className="flex justify-center">
            <PinPad value={pin} onChange={setPin} />
          </div>
          <Button
            type="button"
            className="w-full"
            disabled={!canSubmitPin}
            loading={pinMutation.isPending}
            onClick={() => pinMutation.mutate()}
          >
            Sign in
          </Button>
        </>
      )}

      <p className="text-center text-body">
        <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={onSwitchToPassword}>
          Use password login
        </button>
      </p>
    </div>
  );
}
