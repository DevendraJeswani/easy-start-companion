import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, CircleDashed, Flag, XCircle } from "lucide-react";
import { evaluateBet, gateStatusQuery, paceVsTargetQuery, thresholdsQuery, upsertWeekly, weeklyQuery, type BetEval, type Gate, type Threshold } from "@/lib/api";
import { canEdit, meQuery } from "@/lib/roles";
import { fmtNum, fmtPct } from "@/lib/format";
import { InfoTip, PageHeader, Panel, ProvTag } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/gates")({
  head: () => ({
    meta: [
      { title: "Gates & Decisions · ZENITH Growth Center" },
      { name: "description", content: "Gates & Decisions for the ZENITH growth campaign." },
      { property: "og:title", content: "Gates & Decisions · ZENITH Growth Center" },
      { property: "og:description", content: "Gates & Decisions for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GatesPage,
});

const VERDICT: Record<string, { label: string; cls: string; text: string }> = {
  scale: { label: "SCALE", cls: "bg-success-soft text-success", text: "On or above the stretch line: scale what is working." },
  change: { label: "CHANGE", cls: "bg-warning-soft text-warning", text: "Between the base and stretch lines: change the mix; move budget to the strongest bet." },
  release_reserve_and_local_push: { label: "RELEASE RESERVE + LOCAL PUSH", cls: "bg-destructive-soft text-destructive", text: "Below the base line: release the reserve and run a local push." },
};

function GateIcon({ g }: { g: Gate }) {
  if (g.status === "met") return <CheckCircle2 className="h-5 w-5 text-success" />;
  if (g.status === "missed") return <XCircle className="h-5 w-5 text-destructive" />;
  if (g.status === "checkpoint") return <Flag className="h-5 w-5 text-muted-foreground" />;
  return <CircleDashed className="h-5 w-5 text-muted-foreground" />;
}

function GatesPage() {
  const gates = useQuery(gateStatusQuery());
  const [sel, setSel] = useState<string>("G2");
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Gates & Decisions" subtitle="ZENITH '27 · 12–14 Mar 2027, Kolkata. Plan values are Assumed; 2027 registration inputs are Simulated until real weekly data is entered." />
      <Panel title="Gates" action={<ProvTag kind="Simulated" />}>
        {gates.isLoading ? <p className="text-muted-foreground">Loading…</p> : gates.data?.error ? <p className="text-sm text-muted-foreground">{gates.data.error}</p> : (
          <div className="grid gap-3 md:grid-cols-5">
            {gates.data?.gates.map((g) => (
              <button key={g.code} type="button" onClick={() => setSel(g.code)} className={`rounded-xl border p-4 text-left transition ${sel === g.code ? "border-primary ring-1 ring-primary" : "hover:bg-secondary/50"}`}>
                <div className="flex items-center justify-between"><span className="font-bold">{g.code}</span><GateIcon g={g} /></div>
                <div className="mt-1 text-sm font-medium">{g.title}</div>
                <div className="text-xs text-muted-foreground">{g.gate_date}</div>
                <div className="mt-2 text-xs">{g.threshold_pct !== null ? <>Need ≥{g.threshold_pct}%{g.actual_pct !== null && <> · actual <b>{g.actual_pct}%</b></>}</> : "Checkpoint"}</div>
                <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g.status.replace("_", " ")}</div>
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">{gates.data?.gates.find((g) => g.code === sel)?.criteria}</p>
      </Panel>
      <PacePanel gate={sel} />
      <Thresholds />
      <WeeklyInputs />
    </div>
  );
}

function PacePanel({ gate }: { gate: string }) {
  const p = useQuery(paceVsTargetQuery(gate));
  const d = p.data;
  if (p.isLoading) return null;
  if (!d || d.error) return <Panel title="Pace vs target"><p className="text-sm text-muted-foreground">{d?.error ?? "No data."}</p></Panel>;
  const v = VERDICT[d.rule_verdict]!;
  const lines = [["Stretch", d.lines_at_this_date.stretch], ["Expected", d.lines_at_this_date.expected], ["Base", d.lines_at_this_date.base]] as const;
  const max = Math.max(d.lines_at_this_date.stretch, d.registrations_cum) * 1.05;
  return (
    <Panel title={<span className="flex items-center gap-2">Pace vs target at {gate} <InfoTip>{d.basis}</InfoTip></span>} action={<ProvTag kind="Simulated" />}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="text-sm text-muted-foreground">Registrations as of {d.as_of} (T-{d.days_before_event}d): <b className="text-foreground">{fmtNum(d.registrations_cum)}</b> = {fmtPct(d.actual_pct_of_expected_goal)} of the expected-target goal vs the <b className="text-foreground">{fmtPct(d.curve_pct, 0)}</b> curve ({d.gap_pts > 0 ? "+" : ""}{d.gap_pts} pts).</div>
          <div className="space-y-2">
            {lines.map(([k, val]) => (
              <div key={k}><div className="flex justify-between text-xs"><span>{k} line</span><span className="tabular-nums">{fmtNum(val)}</span></div><div className="h-2 rounded-full bg-secondary"><div className="h-2 rounded-full bg-muted-foreground/40" style={{ width: `${(val / max) * 100}%` }} /></div></div>
            ))}
            <div><div className="flex justify-between text-xs font-semibold"><span>Actual</span><span className="tabular-nums">{fmtNum(d.registrations_cum)}</span></div><div className="h-3 rounded-full bg-secondary"><div className="h-3 rounded-full bg-primary" style={{ width: `${(d.registrations_cum / max) * 100}%` }} /></div></div>
          </div>
          <div className={`rounded-xl p-3 text-sm ${v.cls}`}><b>{v.label}.</b> You are {d.position}. {v.text}</div>
        </div>
        <div className="space-y-3 text-sm">
          <div className="rounded-xl border p-4"><div className="text-xs text-muted-foreground">Forecast final attendees</div><div className="text-4xl font-bold">{fmtNum(d.forecast_attendees)}</div>
            <p className="mt-1 text-muted-foreground">Run-rate {fmtNum(d.run_rate_forecast)}; vs expected {fmtNum(d.targets.expected)}: {d.forecast_vs_expected > 0 ? "+" : ""}{fmtNum(d.forecast_vs_expected)}; vs base {fmtNum(d.targets.base)}: {d.forecast_vs_base > 0 ? "+" : ""}{fmtNum(d.forecast_vs_base)}; stretch {fmtNum(d.targets.stretch)}.</p></div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{d.assumptions.map((a) => <li key={a}>{a}</li>)}<li>Seat cap {fmtNum(d.seat_cap_per_day)} per day: near it, stop selling stay passes and sell only non-stay passes.</li></ul>
          <p className="text-xs text-muted-foreground">Ask the AI Assistant "what should we do about it?" to get a reallocation proposal for a Manager to approve.</p>
        </div>
      </div>
    </Panel>
  );
}

function Thresholds() {
  const t = useQuery(thresholdsQuery());
  return (
    <Panel title="Scale / Change / Stop thresholds" action={<ProvTag kind="Assumed" />}>
      <div className="space-y-4">{(t.data ?? []).map((th) => <BetRow key={th.bet} th={th} />)}</div>
      {(t.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">No thresholds loaded.</p>}
    </Panel>
  );
}

function BetRow({ th }: { th: Threshold }) {
  const [v, setV] = useState(""); const [v2, setV2] = useState("");
  const m = useMutation({ mutationFn: () => evaluateBet(th.bet, Number(v), th.metric2 ? Number(v2) : null) });
  const r: BetEval | undefined = m.data;
  const ok = v !== "" && (!th.metric2 || v2 !== "");
  return (
    <div className="rounded-xl border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><div className="font-semibold">{th.bet}</div><div className="text-xs text-muted-foreground">Checkpoint: {th.checkpoint}</div></div>
      <div className="mt-2 grid gap-2 text-xs md:grid-cols-3">
        <div className="rounded-lg bg-success-soft p-2 text-success"><b>Scale:</b> {th.scale_text}</div>
        <div className="rounded-lg bg-warning-soft p-2 text-warning"><b>Change:</b> {th.change_text}</div>
        <div className="rounded-lg bg-destructive-soft p-2 text-destructive"><b>Stop:</b> {th.stop_text}</div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input className="w-40" type="number" placeholder={th.metric} value={v} onChange={(e) => setV(e.target.value)} />
        {th.metric2 && <Input className="w-40" type="number" placeholder={th.metric2} value={v2} onChange={(e) => setV2(e.target.value)} />}
        <Button size="sm" variant="secondary" disabled={!ok || m.isPending} onClick={() => m.mutate()}>Check verdict</Button>
        {r && !r.error && <span className="text-sm"><b className="uppercase">{r.verdict}</b>: {r.action}</span>}
        {r?.error && <span className="text-sm text-destructive">{r.error}</span>}
      </div>
    </div>
  );
}

function WeeklyInputs() {
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery());
  const w = useQuery(weeklyQuery());
  const [f, setF] = useState({ week_ending: "", registrations_cum: "", spend_cum: "" });
  const save = useMutation({
    mutationFn: () => upsertWeekly({ week_ending: f.week_ending, registrations_cum: Number(f.registrations_cum), spend_cum: f.spend_cum ? Number(f.spend_cum) : null, source: "Actual" }),
    onSuccess: () => { toast.success("Saved"); for (const k of ["weekly", "gate_status", "pace_vs_target"]) qc.invalidateQueries({ queryKey: [k] }); setF({ week_ending: "", registrations_cum: "", spend_cum: "" }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Panel title="Weekly campaign metrics (2027)" action={<ProvTag kind="Simulated" />}>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-muted-foreground"><th className="py-2">Week ending</th><th className="text-right">Registrations (cum.)</th><th className="text-right">Spend (cum.)</th><th>Source</th></tr></thead>
        <tbody>{(w.data ?? []).map((r) => <tr key={r.id} className="border-t"><td className="py-2">{r.week_ending}</td><td className="text-right tabular-nums">{fmtNum(r.registrations_cum)}</td><td className="text-right tabular-nums">{r.spend_cum !== null ? fmtNum(r.spend_cum) : "–"}</td><td>{r.source}</td></tr>)}</tbody>
      </table>
      {canEdit(me?.role) && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Input className="w-44" type="date" value={f.week_ending} onChange={(e) => setF({ ...f, week_ending: e.target.value })} />
          <Input className="w-44" type="number" placeholder="Registrations (cum.)" value={f.registrations_cum} onChange={(e) => setF({ ...f, registrations_cum: e.target.value })} />
          <Input className="w-44" type="number" placeholder="Spend (cum., ₹)" value={f.spend_cum} onChange={(e) => setF({ ...f, spend_cum: e.target.value })} />
          <Button size="sm" disabled={!f.week_ending || !f.registrations_cum || save.isPending} onClick={() => save.mutate()}>Add / update week</Button>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Rows marked Simulated are demo data. Adding a week here changes pace, forecast and gate status immediately.</p>
    </Panel>
  );
}
