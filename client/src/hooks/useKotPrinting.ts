import { useCallback, useState } from "react";
import { api } from "../lib/api";
import { getApiErrorMessage } from "../lib/apiErrors";
import { printKotWithData } from "../lib/print";
import { getPrintSettings } from "../lib/printSettings";
import { emitToast } from "../lib/toastBus";
import type { KotPrintData } from "../types/kotPrint";

function stationAllowed(data: KotPrintData): boolean {
  const want = getPrintSettings().kotStationFilter.trim();
  if (!want) return true;
  const have = (data.station ?? "Main").trim();
  return have === want;
}

/**
 * Fetches KOT JSON, applies device station filter, prints via hidden iframe.
 */
export function useKotPrinting() {
  const [printingId, setPrintingId] = useState<string | null>(null);

  const printKitchenOrder = useCallback(async (kitchenOrderId: string, opts?: { isAuto?: boolean }) => {
    const silentSkip = opts?.isAuto ?? false;
    setPrintingId(kitchenOrderId);
    try {
      const res = await api.get<KotPrintData>(`/kitchen/orders/${kitchenOrderId}/kot`);
      if (!stationAllowed(res.data)) {
        if (!silentSkip) emitToast("This ticket is for another kitchen station (check Printing settings).", "info");
        return;
      }
      await printKotWithData(res.data);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setPrintingId(null);
    }
  }, []);

  return { printKitchenOrder, printingKitchenOrderId: printingId };
}
