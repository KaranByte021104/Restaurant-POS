import { api } from "./api";
import { downloadFile } from "./download";
export async function exportReportCsv(path, filename, params) {
    const q = {};
    for (const [k, v] of Object.entries(params)) {
        if (v === undefined || v === null || v === "")
            continue;
        q[k] = v;
    }
    const res = await api.get(path, { params: { ...q, export: "csv" }, responseType: "blob" });
    downloadFile(res.data, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}
