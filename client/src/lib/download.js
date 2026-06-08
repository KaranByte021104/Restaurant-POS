/**
 * Trigger a browser download from a Blob (CSV/PDF exports).
 * Revokes the object URL after a tick so the download can start.
 */
export function downloadFile(blob, filename) {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => window.URL.revokeObjectURL(url), 2_000);
}
