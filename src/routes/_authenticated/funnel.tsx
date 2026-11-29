import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle } from "lucide-react";
import { campaignMetricsQuery, funnelQuery, paceCurveQuery } from "@/lib/api";
import { planSummaryQuery } from "@/lib/metrics";
import { useDataset } from "@/lib/dataset";
import { fmtINR, fmtNum, fmtPct } from "@/lib/format";
import { InfoTip, PageHeader, Panel, ProvTag } from "@/components/zenith/ui";

export const Route = createFileRoute("/_authenticated/funnel")({
  head: () => ({
    meta: [
      { title: "Funnel · ZENITH Growth Center" },
      { name: "description", content: "Funnel for the ZENITH growth campaign." },
      { property: "og:title", content: "Funnel · ZENITH Growth Center" },
      { property: "og:description", content: "Funnel for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FunnelPage,
});

function Bar({ label, value, max, sub, tone = "primary" }: { label: string; value: number; max: number; sub?: string; tone?: "primary" | "muted" | "warn" }) {
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  const color = tone === "warn" ? "bg-warning" : tone === "muted" ? "bg-muted-foreground/40" : "bg-primary";
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{label}</span><span className="tabular-nums">{fmtNum(value)}{sub && <span className="ml-2 text-xs text-muted-foreground">{sub}</span>}</span></div>
      <div className="h-3 rounded-full bg-secondary"><div className={`h-3 rounded-full ${color}`} style={{ width: `${w}%` }} /></div>
    </div>
  );
}

function FunnelPage() {
  const { dataset } = useDataset();
  const f = useQuery(funnelQuery());
  const camps = useQuery(campaignMetricsQuery());
  const curve = useQuery(paceCurveQuery());
  const plan = useQuery(planSummaryQuery());

  if (f.isLoading) return <div className="p-8 text-muted-foreground">Loading funnel…</div>;
  if (f.error || !f.data || f.data.error) {
    return <div className="mx-auto max-w-xl py-24 text-center"><h1 className="text-2xl font-bold">No funnel data yet</h1><p className="mt-2 text-muted-foreground">{f.data?.error ?? "Import the 2025 dataset on the Data page (admin)."}</p></div>;
  }
  const d = f.data, s = d.summary;
  const top = d.stages[0]?.value ?? 1;
  const personTop = s.identified;
  const paid = camps.data?.groups.find((g) => g.group.startsWith("Paid"));
  const noShow = s.confirmed - (s.confirmed_attended ?? 0);

  // 2027 expected funnel (Simulated): target attendees pushed back up the funnel with the 2025 step ratios.
  const target = plan.data?.event?.target_expected ?? null;
  const perReg = s.registered > 0 ? s.attended / s.registered : null;
  const regs27 = target && perReg ? target / perReg : null;
  const sim27 = regs27 && s.registered > 0
    ? { identified: regs27 * (s.identified / s.registered), registered: regs27, confirmed: regs27 * (s.confirmed / s.registered), attended: target! }
    : null;

  const chart = (curve.data ?? []).filter((r) => r.days_before <= 60).map((r) => ({ n: r.days_before, pct: r.pct }));
  const leakStep = d.biggest_leak.step;
  if (dataset === "2027") return <PlanFunnel target={target} summary={s} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Funnel" subtitle="CampusFest 2025 (Source) with the ZENITH '27 expected funnel (Simulated)" />

      <Panel title="2025 funnel" action={<ProvTag kind="Source" />}>
        <div className="space-y-4">
          {d.stages.map((st, i) => (
            <Bar key={st.key} label={st.label} value={st.value} max={i === 0 ? top : personTop > 0 ? personTop : top} tone={i === 0 ? "muted" : st.key === "attended" ? "primary" : "primary"}
              sub={st.conversion_from_previous_pct !== null ? `${fmtPct(st.conversion_from_previous_pct)} of previous${st.key === "attended" ? " (show-up basis: confirmed people who attended ÷ confirmed)" : ""}` : "not unique people"} />
          ))}
        </div>
        <p className="mt-4 text-xs text-muted-foreground">{d.basis}</p>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title={<span className="flex items-center gap-2">Show-up <InfoTip>{d.show_up_basis}. Total attended ({fmtNum(s.attended)}) also includes {fmtNum(s.walk_ins)} walk-ins and unconfirmed people, so it is never divided by confirmed.</InfoTip></span>} action={<ProvTag kind="Source" />}>
          <div className="text-4xl font-bold">{fmtPct(d.show_up_pct)}</div>
          <p className="mt-2 text-sm text-muted-foreground">{fmtNum(s.confirmed_attended)} of {fmtNum(s.confirmed)} confirmed people attended. Total unique attendees: <b className="text-foreground">{fmtNum(s.attended)}</b> (incl. {fmtNum(s.walk_ins)} walk-ins).</p>
        </Panel>
        <Panel title="Day 1 vs Day 2" action={<ProvTag kind="Source" />}>
          <div className="space-y-3">
            <Bar label="Day 1" value={s.day1} max={Math.max(s.day1, s.day2)} />
            <Bar label="Day 2" value={s.day2} max={Math.max(s.day1, s.day2)} />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{fmtNum(s.both_days)} people ({fmtPct(d.both_days_pct)} of attendees) came both days.</p>
        </Panel>
        <Panel title="Spend timing" action={<ProvTag kind="Source" />}>
          <div className="text-4xl font-bold">{fmtPct(d.spend_timing.before_t30_pct)}</div>
          <p className="mt-2 text-sm text-muted-foreground">of {fmtINR(d.spend_timing.total_spend)} was spent before T-30, while only about half of registrations had arrived by then.</p>
        </Panel>
      </div>

      <Panel title="Biggest drop-off" action={<ProvTag kind="Source" />}>
        <div className="flex gap-4 rounded-xl border border-warning/40 bg-warning-soft p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <div className="text-sm leading-relaxed">
            <p className="font-semibold">{leakStep} loses {fmtPct(d.biggest_leak.drop_pct)} of people.</p>
            <p className="mt-1 text-muted-foreground">
              {leakStep.includes("attended")
                ? <>{fmtNum(noShow)} confirmed people did not show up. {paid ? <>The weakest source is <b className="text-foreground">{paid.group}</b>: only {fmtPct(paid.show_up_registered_pct)} of its registered people attended (vs {fmtPct(camps.data?.groups.find((g) => g.group.startsWith("Partner"))?.show_up_registered_pct)} for partner channels), at {fmtINR(paid.cost_per_attendee)} per attendee. </> : null}Commitment (reconfirmation, reminders) is the lever.</>
                : <>Fewer registered than identified: the interest was captured but not converted. Check the Campaigns page for which sources convert best.</>}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">Judged between person-level stages only; reach is platform-reported and not a count of unique people.</p>
          </div>
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={<span className="flex items-center gap-2">Engagement vs show-up <InfoTip>{d.engagement.basis}</InfoTip></span>} action={<ProvTag kind="Source" />}>
          <div className="space-y-4">
            {d.engagement.buckets.map((b) => <Bar key={b.bucket} label={b.bucket} value={b.show_up_pct} max={100} sub={`${fmtNum(b.attended)} of ${fmtNum(b.registered)} registered`} />)}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Base: registered people who attended. More actions before the event means better show-up, up to 3–4 actions.</p>
        </Panel>
        <Panel title="Registration pace vs gates" action={<ProvTag kind="Source" />}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="n" reversed type="number" domain={[0, 60]} label={{ value: "days before event", position: "insideBottom", offset: -2, fontSize: 11 }} tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${v}%`} labelFormatter={(n) => `T-${n}`} />
                {[[30, "G2"], [14, "G3"], [7, "G4"]].map(([n, g]) => <ReferenceLine key={String(g)} x={n as number} stroke="currentColor" strokeDasharray="4 4" label={{ value: String(g), fontSize: 11 }} />)}
                <Line type="monotone" dataKey="pct" stroke="var(--color-primary, #6d28d9)" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Share of final registrants who registered before (event start date − N days): T-30 {fmtPct(curve.data?.find((r) => r.days_before === 30)?.pct)}, T-14 {fmtPct(curve.data?.find((r) => r.days_before === 14)?.pct)}, T-7 {fmtPct(curve.data?.find((r) => r.days_before === 7)?.pct)}. Gates use the deck thresholds 51 / 78 / 90%.</p>
        </Panel>
      </div>

      <Panel title="2025 actual vs 2027 expected" action={<ProvTag kind="Simulated" />}>
        {sim27 ? (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-2">Stage</th><th className="text-right">2025 (Source)</th><th className="text-right">2027 expected (Simulated)</th></tr></thead>
            <tbody>
              {[["Identified", s.identified, sim27.identified], ["Registered", s.registered, sim27.registered], ["Confirmed", s.confirmed, sim27.confirmed], ["Attended", s.attended, sim27.attended]].map(([k, a, b]) => (
                <tr key={String(k)} className="border-t"><td className="py-2">{k}</td><td className="text-right tabular-nums">{fmtNum(a as number)}</td><td className="text-right tabular-nums">{fmtNum(b as number)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="text-sm text-muted-foreground">The 2027 plan is not loaded.</p>}
        <p className="mt-3 text-xs text-muted-foreground">2027 expected pushes the expected target ({fmtNum(target)} attendees) back up the funnel with 2025's step ratios. It is a simulation, not a forecast of observed data.</p>
      </Panel>

      <p className="text-xs text-muted-foreground">Not in the data: {d.not_in_data.join(", ")}. The app does not guess these.</p>
    </div>
  );
}

function PlanFunnel({ target, summary }: { target: number | null; summary: import("@/lib/metrics").Summary }) {
  const attendanceRate = summary.registered > 0 ? summary.attended / summary.registered : 0;
  const confirmedRate = summary.registered > 0 ? summary.confirmed / summary.registered : 0;
  const registered = target && attendanceRate > 0 ? target / attendanceRate : null;
  const identifiedRate = summary.reach > 0 ? summary.identified / summary.reach : 0;
  const identified = registered && summary.registered > 0 ? registered * (summary.identified / summary.registered) : null;
  const confirmed = registered !== null ? registered * confirmedRate : null;
  const stages = [
    ["Identified", identified], ["Registered", registered], ["Confirmed", confirmed], ["Target attendees", target],
  ] as const;
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHeader title="Funnel · 2027 plan" subtitle="Forward-looking funnel derived from the 2027 expected attendee target and 2025 observed conversion rates. All 2027 values are Simulated." />
    <Panel title="2027 target funnel" action={<ProvTag kind="Simulated" />}>
      {!target || !registered ? <p className="text-sm text-muted-foreground">A 2027 attendee target and usable 2025 conversion data are required to calculate this funnel.</p> :
        <div className="grid gap-3 md:grid-cols-4">{stages.map(([label,value])=><div key={label} className="rounded-xl bg-secondary/50 p-4"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 text-2xl font-bold">{fmtNum(value ?? 0)}</div></div>)}</div>}
      <p className="mt-3 text-xs text-muted-foreground">Calculated by working backwards from the target attendee count using the historical registration-to-attendance and registration-to-confirmation rates. This is a planning estimate, not observed 2027 performance.</p>
    </Panel>
    <Panel title="Historical conversion assumptions" action={<ProvTag kind="Source" />}>
      <div className="grid gap-3 md:grid-cols-3"><div className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">Identified → registered</div><b>{fmtPct(summary.identified > 0 ? summary.registered / summary.identified * 100 : null)}</b></div><div className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">Registered → confirmed</div><b>{fmtPct(summary.registered > 0 ? summary.confirmed / summary.registered * 100 : null)}</b></div><div className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">Registered → attended</div><b>{fmtPct(summary.registered > 0 ? summary.attended / summary.registered * 100 : null)}</b></div></div>
      <p className="mt-3 text-xs text-muted-foreground">These rates come from the 2025 historical dataset and are shown as Source; they are used only as planning assumptions for 2027.</p>
    </Panel>
  </div>;
}
