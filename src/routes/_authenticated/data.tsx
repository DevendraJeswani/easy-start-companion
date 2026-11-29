import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, AlertTriangle, Upload, RotateCcw, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAdminPreview } from "@/components/zenith/admin-preview";
import { meQuery } from "@/lib/roles";
import { summaryQuery, type Summary } from "@/lib/metrics";
import { SOURCE_SHEETS, normalizeHeader, type SourceTable } from "@/lib/source-sheets";
import { sheetToRows } from "@/lib/xlsx-parse";
import { fmtNum } from "@/lib/format";
import { PageHeader, Panel, ProvTag } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/data")({
  head: () => ({
    meta: [
      { title: "Data · ZENITH Growth Center" },
      { name: "description", content: "Import and edit the source dataset." },
      { property: "og:title", content: "Data · ZENITH Growth Center" },
      { property: "og:description", content: "Import and edit the source dataset." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DataPage,
});

type Json = string | number | boolean | null;
const BATCH = 500;

// What each check measures, used to explain any mismatch with the expected value.
const EXPLAIN: Record<string, string> = {
  reach: "Sum of reported_reach, with repeated activity IDs (import-retry copies) counted once.",
  identified: "Distinct people with person_type = external; internal, staff and test people are excluded.",
  registered: "Distinct external people with a registration.",
  confirmed: "Registrations (all person types) whose latest status version before event start is 'confirmed'. External-only would be lower by the internal, staff and test registrations.",
  attended: "Distinct external people with an admitted + verified check-in; repeated event IDs count once.",
  day1: "Distinct external verified admissions on the event's first day.",
  day2: "Distinct external verified admissions on the event's second day.",
  spend: "Sum of marketing_spend_inr, with repeated activity IDs counted once.",
};

function DataPage() {
  const { isPreview } = useAdminPreview();
  const { data: me } = useQuery(meQuery());
  if (me && me.role !== "admin" && !isPreview) return <div className="mx-auto max-w-xl py-24 text-center"><h1 className="text-2xl font-bold">Admins only</h1><p className="mt-2 text-muted-foreground">Open Admin Preview to explore this panel.</p></div>;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Data" subtitle="CampusFest 2025 – source data (historical)" />
      <div className="grid gap-6 lg:grid-cols-2">
        <ImportPanel />
        <ChecksPanel />
      </div>
      <RowEditor />
    </div>
  );
}

function useCounts() {
  return useQuery({
    queryKey: ["source_counts"],
    queryFn: async () => {
      const out: Record<string, number> = {};
      for (const s of SOURCE_SHEETS) {
        const { count } = await supabase.from(s.table).select("id", { count: "exact", head: true });
        out[s.table] = count ?? 0;
      }
      return out;
    },
  });
}

function ImportPanel() {
  const { isPreview, requestAdminAction } = useAdminPreview();
  const qc = useQueryClient();
  const counts = useCounts();
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const hasData = Object.values(counts.data ?? {}).some((n) => n > 0);

  async function handleFile(file: File) {
    setErrors([]);
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await file.arrayBuffer(), { cellNF: true });
    const parsed: { table: SourceTable; rows: Record<string, Json>[] }[] = [];
    const problems: string[] = [];
    for (const s of SOURCE_SHEETS) {
      const ws = wb.Sheets[s.sheet];
      if (!ws) { problems.push(`Missing sheet "${s.sheet}"`); continue; }
      const rows = sheetToRows(XLSX, ws as unknown as Record<string, unknown>) as Record<string, Json>[];
      const cols = new Set(rows.flatMap((r) => Object.keys(r)));
      const missing = s.required.filter((c) => !cols.has(c));
      if (missing.length) problems.push(`"${s.sheet}" is missing columns: ${missing.join(", ")}`);
      parsed.push({ table: s.table, rows });
    }
    if (problems.length) { setErrors(problems); return; }
    if (hasData) { setErrors(["Data is already loaded. Use “Reset and re-import” first."]); return; }

    const total = parsed.reduce((a, p) => a + p.rows.length, 0);
    let done = 0;
    try {
      for (const p of parsed) {
        for (let i = 0; i < p.rows.length; i += BATCH) {
          setProgress({ done, total, label: p.table });
          const { error } = await supabase.rpc("import_rows", { p_table: p.table, p_rows: p.rows.slice(i, i + BATCH), p_offset: i });
          if (error) throw error;
          done += Math.min(BATCH, p.rows.length - i);
        }
      }
      await supabase.from("datasets").update({ imported_at: new Date().toISOString() }).eq("id", "2025");
      setProgress({ done: total, total, label: "Done" });
      toast.success(`Imported ${fmtNum(total)} rows`);
    } catch {
      toast.error("Import stopped part-way. Reset and try again.");
    }
    qc.invalidateQueries();
  }

  async function reset() {
    const { error } = await supabase.rpc("reset_source_data");
    if (error) toast.error("Reset failed"); else toast.success("Source data cleared");
    setProgress(null);
    qc.invalidateQueries();
  }

  return (
    <Panel title="Import Attendee_Dataset.xlsx" action={<ProvTag kind="Source" />}>
      <div className="flex flex-wrap gap-3">
        <Button asChild disabled={!!progress && progress.done < progress.total} onClick={(e) => { if (isPreview) { e.preventDefault(); requestAdminAction(); } }}>
          <label className="cursor-pointer">
            <Upload className="h-4 w-4" /> Choose Excel file
            <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ""; }} />
          </label>
        </Button>
        <Button variant="outline" onClick={() => { if (isPreview) requestAdminAction(); else setConfirmReset(true); }} disabled={!hasData}><RotateCcw className="h-4 w-4" /> Reset and re-import</Button>
      </div>
      {progress && (
        <div className="mt-5">
          <Progress value={(progress.done / Math.max(progress.total, 1)) * 100} />
          <p className="mt-2 text-xs text-muted-foreground">{progress.label} · {fmtNum(progress.done)} / {fmtNum(progress.total)} rows</p>
        </div>
      )}
      {errors.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-xl bg-destructive-soft p-4 text-sm text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      )}
      <table className="mt-5 w-full text-sm">
        <tbody>
          {SOURCE_SHEETS.map((s) => (
            <tr key={s.table} className="border-t"><td className="py-2">{s.sheet}</td><td className="text-right font-medium">{fmtNum(counts.data?.[s.table] ?? 0)} rows</td></tr>
          ))}
        </tbody>
      </table>
      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all 2025 source data?</AlertDialogTitle>
            <AlertDialogDescription>Every imported row and every row edit is removed. You can import the file again afterwards.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={reset}>Clear data</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

function ChecksPanel() {
  const s = useQuery(summaryQuery());
  const exp = useQuery({
    queryKey: ["data_check_expectations"],
    queryFn: async () => (await supabase.from("data_check_expectations").select("*").order("sort")).data ?? [],
  });
  return (
    <Panel title="Data checks" action={<span className="text-xs text-muted-foreground">Computed vs expected 2025 values</span>}>
      <ul className="space-y-2">
        {(exp.data ?? []).map((e) => {
          const actual = s.data ? Number(s.data[e.metric as keyof Summary] ?? 0) : 0;
          const diff = actual - e.expected;
          const ok = Math.abs(diff) <= (e.expected * e.tolerance_pct) / 100;
          return (
            <li key={e.metric} className="rounded-xl border p-3">
              <div className="flex items-center gap-3">
                {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />}
                <span className="flex-1 text-sm font-medium">{e.label}</span>
                <span className="text-sm">{fmtNum(actual)}</span>
                <span className="w-28 text-right text-xs text-muted-foreground">expected {e.tolerance_pct > 0 ? "≈" : ""}{fmtNum(e.expected)}</span>
              </div>
              {!ok && <p className="mt-2 pl-7 text-xs text-muted-foreground">Off by {diff > 0 ? "+" : ""}{fmtNum(diff)}. {EXPLAIN[e.metric]}</p>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

const PAGE = 25;

function RowEditor() {
  const { isPreview, requestAdminAction } = useAdminPreview();
  const qc = useQueryClient();
  const [table, setTable] = useState<SourceTable>("src_daily_marketing");
  const [page, setPage] = useState(0);
  const [field, setField] = useState("");
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState<{ id: number; data: Record<string, Json> } | null>(null);

  const rows = useQuery({
    queryKey: ["src_rows", table, page, field, value],
    queryFn: async () => {
      let q = supabase.from(table).select("id,row_num,data", { count: "exact" }).order("row_num");
      if (field && value) q = q.eq(`data->>${normalizeHeader(field)}`, value);
      const { data, count, error } = await q.range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw error;
      return { data: (data ?? []) as { id: number; row_num: number; data: Record<string, Json> }[], count: count ?? 0 };
    },
  });
  const cols = Object.keys(rows.data?.data[0]?.data ?? {});

  async function save() {
    if (isPreview) { requestAdminAction(); return; }
    if (!editing) return;
    const { error } = await supabase.from(table).update({ data: editing.data, updated_at: new Date().toISOString() }).eq("id", editing.id);
    if (error) { toast.error("Could not save the row"); return; }
    toast.success("Row saved — all analytics updated");
    setEditing(null);
    qc.invalidateQueries();
  }

  return (
    <Panel title="Edit source rows" action={<ProvTag kind="Source" />}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select value={table} onValueChange={(v) => { setTable(v as SourceTable); setPage(0); setField(""); setValue(""); }}>
          <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
          <SelectContent>{SOURCE_SHEETS.map((s) => <SelectItem key={s.table} value={s.table}>{s.sheet}</SelectItem>)}</SelectContent>
        </Select>
        <Input className="w-44" placeholder="Filter column (e.g. campaign_id)" value={field} onChange={(e) => { setField(e.target.value); setPage(0); }} />
        <Input className="w-40" placeholder="equals (e.g. C02)" value={value} onChange={(e) => { setValue(e.target.value); setPage(0); }} />
        <span className="ml-auto text-xs text-muted-foreground">{fmtNum(rows.data?.count ?? 0)} rows</span>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-xs">
          <thead className="bg-secondary/60 text-left"><tr><th className="px-3 py-2">#</th>{cols.map((c) => <th key={c} className="whitespace-nowrap px-3 py-2">{c}</th>)}<th /></tr></thead>
          <tbody>
            {(rows.data?.data ?? []).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2 text-muted-foreground">{r.row_num}</td>
                {cols.map((c) => <td key={c} className="max-w-48 truncate whitespace-nowrap px-3 py-2">{String(r.data[c] ?? "")}</td>)}
                <td className="px-2"><Button size="sm" variant="ghost" aria-label={`Edit row ${r.row_num}`} onClick={() => { if (isPreview) requestAdminAction(); else setEditing({ id: r.id, data: { ...r.data } }); }}><Pencil className="h-3.5 w-3.5" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={(page + 1) * PAGE >= (rows.data?.count ?? 0)} onClick={() => setPage((p) => p + 1)}>Next</Button>
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit row</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {editing && Object.entries(editing.data).map(([k, v]) => (
              <label key={k} className="grid gap-1 text-xs">
                <span className="text-muted-foreground">{k}</span>
                <Input
                  value={v === null ? "" : String(v)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const next: Json = raw === "" ? null : typeof v === "number" && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
                    setEditing({ ...editing, data: { ...editing.data, [k]: next } });
                  }}
                />
              </label>
            ))}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
