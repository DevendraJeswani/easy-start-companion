// Reads Attendee_Dataset.xlsx into { src_table: rows[] } using the same parser as the browser import.
import { createRequire } from "node:module";
import { SOURCE_SHEETS } from "../../src/lib/source-sheets.ts";
import { sheetToRows } from "../../src/lib/xlsx-parse.ts";
const require = createRequire(import.meta.url);

export function loadWorkbook(path) {
  const XLSX = require("xlsx");
  const wb = XLSX.readFile(path, { cellNF: true });
  const out = {};
  const problems = [];
  for (const s of SOURCE_SHEETS) {
    const ws = wb.Sheets[s.sheet];
    if (!ws) { problems.push(`Missing sheet "${s.sheet}"`); continue; }
    const rows = sheetToRows(XLSX, ws);
    const cols = new Set(rows.flatMap((r) => Object.keys(r)));
    const missing = s.required.filter((c) => !cols.has(c));
    if (missing.length) problems.push(`"${s.sheet}" is missing columns: ${missing.join(", ")}`);
    out[s.table] = rows;
  }
  return { rows: out, problems };
}
