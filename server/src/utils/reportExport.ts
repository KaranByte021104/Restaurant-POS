/**
 * Shared CSV helpers for `/api/v1/reports/*` exports.
 * Null/undefined → empty cell; commas/newlines → quoted fields.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function reportToCsv(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `${lines.join("\n")}\n`;
}

export function csvRow(values: unknown[]): string {
  return `${values.map(escapeCsvCell).join(",")}\n`;
}
