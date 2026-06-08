import { createElement } from "react";
import { api } from "./api";
import { getApiErrorMessage } from "./apiErrors";
import { generateAndDownloadPdf } from "./pdf";
import { ShiftReportDocument } from "../pdf/ShiftReportDocument";
import type { ShiftReportDataPdf } from "../types/shiftReportPdf";

export async function downloadShiftReportPdf(shiftId: string): Promise<void> {
  const res = await api.get<ShiftReportDataPdf>(`/shifts/${shiftId}/report`);
  const safeId = shiftId.replace(/[/\\?%*:|"<>]/g, "-");
  await generateAndDownloadPdf(createElement(ShiftReportDocument, { data: res.data }), `Shift-Report-${safeId}.pdf`);
}

export function shiftReportPdfErrorMessage(e: unknown): string {
  return getApiErrorMessage(e);
}
