// Timezone-independent worksheet → rows. Shared by the browser import (Data page) and the node seed/verify scripts
// (which run this file directly with Node's type stripping, so keep it free of enums and path aliases).
// SheetJS "cellDates" builds Date objects with a seconds-level drift that depends on the machine's timezone, so we read the
// raw Excel serial of date-formatted cells and write naive IST text (YYYY-MM-DDTHH:mm:ss), which is how the source defines them.

type Cell = { t?: string; v?: unknown; z?: string | number };
type Ws = Record<string, unknown>;
type XlsxLike = {
  utils: { decode_range: (r: string) => { s: { r: number; c: number }; e: { r: number; c: number } }; encode_cell: (c: { r: number; c: number }) => string };
  SSF: { is_date: (fmt: string) => boolean };
};

export type CellValue = string | number | boolean | null;

export const normalizeHeaderName = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Excel serial day number → naive IST timestamp text. */
export function serialToText(serial: number): string {
  const secs = Math.round((serial - 25569) * 86400);
  return new Date(secs * 1000).toISOString().slice(0, 19);
}

export function sheetToRows(XLSX: XlsxLike, ws: Ws): Record<string, CellValue>[] {
  const ref = ws["!ref"] as string | undefined;
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const headers: string[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = ws[XLSX.utils.encode_cell({ r: range.s.r, c })] as Cell | undefined;
    headers[c] = cell?.v == null ? "" : normalizeHeaderName(String(cell.v));
  }
  const rows: Record<string, CellValue>[] = [];
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const row: Record<string, CellValue> = {};
    let any = false;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const key = headers[c];
      if (!key) continue;
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as Cell | undefined;
      let val: CellValue = null;
      if (cell && cell.v !== undefined && cell.v !== null && cell.v !== "") {
        if (cell.t === "n" && typeof cell.v === "number" && cell.z !== undefined && typeof cell.z === "string" && XLSX.SSF.is_date(cell.z)) val = serialToText(cell.v);
        else if (cell.t === "d" && cell.v instanceof Date) val = serialToText(cell.v.getTime() / 86400000 + 25569);
        else if (typeof cell.v === "number" || typeof cell.v === "boolean") val = cell.v;
        else val = String(cell.v);
      }
      if (val !== null) any = true;
      row[key] = val;
    }
    if (any) rows.push(row);
  }
  return rows;
}
