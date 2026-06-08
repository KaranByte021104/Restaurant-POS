import { api } from "./api";
import { downloadFile } from "./download";

export async function exportReportCsv(
  path: string,
  filename: string,
  params: Record<string, string | number | undefined | null>,
) {
  const q: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    q[k] = v;
  }
  const res = await api.get(path, { params: { ...q, export: "csv" }, responseType: "blob" });
  downloadFile(res.data as Blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}
