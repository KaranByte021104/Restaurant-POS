import { createElement } from "react";
import { api } from "./api";
import { getApiErrorMessage } from "./apiErrors";
import { generateAndDownloadPdf } from "./pdf";
import { ShiftReportDocument } from "../pdf/ShiftReportDocument";
export async function downloadShiftReportPdf(shiftId) {
    const res = await api.get(`/shifts/${shiftId}/report`);
    const safeId = shiftId.replace(/[/\\?%*:|"<>]/g, "-");
    await generateAndDownloadPdf(createElement(ShiftReportDocument, { data: res.data }), `Shift-Report-${safeId}.pdf`);
}
export function shiftReportPdfErrorMessage(e) {
    return getApiErrorMessage(e);
}
