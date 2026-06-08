import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { PinPad } from "../../components/ui/PinPad";
import { kdsApi } from "../../lib/kdsApi";
import { KDS_OUTLET_LABEL_KEY, setKdsSession } from "../../lib/kdsStorage";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { emitToast } from "../../lib/toastBus";

const PIN_LEN = 4;

type Props = {
  onLoggedIn: () => void;
  onPrimeAudio: () => void;
};

export function KitchenLogin({ onLoggedIn, onPrimeAudio }: Props) {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (pin.length !== PIN_LEN) {
      emitToast("Enter the 4-digit kitchen PIN.", "info");
      return;
    }
    setLoading(true);
    try {
      const res = await kdsApi.post("/kitchen/auth", { kitchenPin: pin });
      const { accessToken, refreshToken, outletName } = res.data as {
        accessToken: string;
        refreshToken: string;
        outletName: string;
      };
      setKdsSession({ accessToken, refreshToken });
      try {
        const label = typeof outletName === "string" ? outletName.trim() : "";
        if (label) localStorage.setItem(KDS_OUTLET_LABEL_KEY, label);
        else localStorage.removeItem(KDS_OUTLET_LABEL_KEY);
      } catch {
        /* ignore */
      }
      onPrimeAudio();
      onLoggedIn();
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 bg-[hsl(var(--surface))] px-4 py-12 text-[hsl(var(--text-primary))]">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight text-[hsl(var(--text-primary))]">Kitchen display</h1>
        <p className="mt-2 text-lg text-[hsl(var(--text-muted))]">Enter the kitchen PIN for this venue</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-[hsl(var(--text-muted))]">
          Use the <span className="font-medium text-[hsl(var(--text-primary))]">kitchen PIN</span> from Settings →
          Outlets (outlet preferences). Staff POS PINs only work here if you deliberately set the kitchen PIN to the same
          number.
        </p>
      </div>
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-[var(--shadow-soft)]">
        <div>
          <p className="mb-3 text-label uppercase tracking-wide text-[hsl(var(--text-muted))]">Kitchen PIN</p>
          <div
            className="mb-5 flex justify-center gap-2 sm:gap-3"
            role="status"
            aria-live="polite"
            aria-label={`PIN entered: ${pin.length} of ${PIN_LEN} digits`}
          >
            {Array.from({ length: PIN_LEN }, (_, i) => {
              const filled = i < pin.length;
              return (
                <div
                  key={i}
                  className="flex h-14 w-11 shrink-0 items-center justify-center rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface))] sm:h-16 sm:w-12"
                >
                  <span
                    className={
                      filled
                        ? "select-none text-2xl font-semibold leading-none text-[hsl(var(--text-primary))] sm:text-3xl"
                        : "select-none text-xl font-light text-[hsl(var(--text-muted))] sm:text-2xl"
                    }
                    aria-hidden
                  >
                    {filled ? "•" : "○"}
                  </span>
                </div>
              );
            })}
          </div>
          <PinPad value={pin} onChange={setPin} maxLength={PIN_LEN} />
        </div>
        <Button
          type="button"
          className="h-12 w-full text-lg"
          loading={loading}
          onClick={() => {
            onPrimeAudio();
            void submit();
          }}
        >
          Connect
        </Button>
      </div>
    </div>
  );
}
