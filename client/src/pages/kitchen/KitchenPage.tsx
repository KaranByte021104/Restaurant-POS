import { useCallback, useMemo, useState } from "react";
import { KdsSocketProvider } from "../../providers/KdsSocketProvider";
import {
  KDS_AUDIO_KEY,
  KDS_OUTLET_LABEL_KEY,
  getKdsAccessToken,
  getOutletIdFromKdsToken,
} from "../../lib/kdsStorage";
import { useKitchenSound } from "../../hooks/useKitchenSound";
import { KitchenLogin } from "./KitchenLogin";
import { KitchenQueueView } from "./KitchenQueueView";

function readOutletLabel(): string {
  try {
    return localStorage.getItem(KDS_OUTLET_LABEL_KEY)?.trim() || "Kitchen";
  } catch {
    return "Kitchen";
  }
}

export function KitchenPage() {
  const [session, setSession] = useState(0);
  const token = getKdsAccessToken();
  const outletId = getOutletIdFromKdsToken();
  const outletLabel = useMemo(() => readOutletLabel(), [session]);

  const [audioOn, setAudioOn] = useState(() => {
    try {
      return localStorage.getItem(KDS_AUDIO_KEY) !== "0";
    } catch {
      return true;
    }
  });

  const sound = useKitchenSound(audioOn);

  const bumpSession = useCallback(() => setSession((s) => s + 1), []);

  if (!token || !outletId) {
    return (
      <div className="min-h-screen bg-[hsl(var(--surface))] text-[hsl(var(--text-primary))]">
        <KitchenLogin
          onPrimeAudio={sound.prime}
          onLoggedIn={() => {
            bumpSession();
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[hsl(var(--surface))] text-[hsl(var(--text-primary))]">
    <KdsSocketProvider accessToken={token} outletId={outletId}>
      <KitchenQueueView
        key={session}
        outletLabel={outletLabel}
        primeAudio={sound.prime}
        playPing={() => {
          sound.prime();
          sound.playPing();
        }}
        onLogout={() => bumpSession()}
        audioEnabled={audioOn}
        onAudioEnabledChange={setAudioOn}
      />
    </KdsSocketProvider>
    </div>
  );
}
