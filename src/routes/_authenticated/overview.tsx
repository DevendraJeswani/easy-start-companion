import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useDataset } from "@/lib/dataset";
import { derive, paceQuery, planSummaryQuery, summaryQuery, type Summary } from "@/lib/metrics";
import { weeklyQuery } from "@/lib/api";
import { deltaPct, fmtCompact, fmtINR, fmtNum, fmtPct } from "@/lib/format";
import { DeltaChip, InfoTip, KpiCard, PageHeader, Panel, PillToggle, ProvTag, type Provenance } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/overview")({
  head: () => ({
    meta: [
      { title: "Overview · ZENITH Growth Center" },
      { name: "description", content: "Headline growth KPIs, funnel, targets and budget." },
      { property: "og:title", content: "Overview · ZENITH Growth Center" },
      { property: "og:description", content: "Headline growth KPIs, funnel, targets and budget." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Overview,
});

/** Date-only math on "YYYY-MM-DD" or a full timestamp ("YYYY-MM-DDTHH:mm:ss"); null when the input is not a valid date. */
function addDays(iso: string, days: number): string | null {
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function Overview() {
  const { dataset } = useDataset();
  return dataset === "2025" ? <Overview2025 /> : <Overview2027 />;
}

function Overview2025() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const cur = useQuery(summaryQuery());
  const s = cur.data;
  const priorDate = s?.history_end ? addDays(s.history_end, period === "week" ? -7 : -30) : null;
  const prior = useQuery({ ...summaryQuery(priorDate), enabled: !!priorDate });
  const t14 = s?.event_start ? addDays(s.event_start, -14) : null;
  const snap14 = useQuery({ ...summaryQuery(t14), enabled: !!t14 });
  const pace = useQuery(paceQuery());

  if (cur.isLoading) return <div className="text-muted-foreground">Loading…</div>;
  if (!s || !s.event_start) return <EmptyState />;

  const p = prior.data;
  const d = derive(s);
  const dp = p ? derive(p) : null;
  const label = period === "week" ? "vs 7 days earlier" : "vs 30 days earlier";
  const chip = (a: number | null, b: number | null | undefined, invert = false) => (
    <DeltaChip value={deltaPct(a, b ?? null)} invert={invert} label={label} />
  );

  // Back-test of the projection: registrations 14 days out ÷ pace share at T-14 × registration→attendance rate.
  const paceAt14 = (pace.data ?? []).filter((r) => r.days_before >= 14).at(-1);
  const attendPerReg = s.registered > 0 ? s.attended / s.registered : 0;
  const projected = snap14.data && paceAt14 && paceAt14.pct > 0 ? (snap14.data.registered / (paceAt14.pct / 100)) * attendPerReg : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Overview"
        subtitle={`${s.event_name ?? "2025 event"} · ${String(s.event_start).slice(0, 10)} → ${String(s.event_end ?? "").slice(0, 10)} · CampusFest 2025 – source data (historical)`}
        action={<PillToggle value={period} onChange={setPeriod} options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }]} />}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Reach" value={fmtCompact(s.reach)} prov="Source" delta={chip(s.reach, p?.reach)} tip="Sum of reported_reach across daily marketing rows (repeated activity IDs counted once)." />
        <KpiCard label="Identified" value={fmtNum(s.identified)} prov="Source" delta={chip(s.identified, p?.identified)} tip="Distinct external people (person_type = external)." />
        <KpiCard label="Registered" value={fmtNum(s.registered)} prov="Source" delta={chip(s.registered, p?.registered)} tip="Distinct external people with a registration." />
        <KpiCard label="Confirmed" value={fmtNum(s.confirmed)} prov="Source" delta={chip(s.confirmed, p?.confirmed)} tip="Registrations (all person types) whose latest status before the event starts is 'confirmed'. External-only is lower by internal, staff and test registrations." />
        <KpiCard label="Attended" value={fmtNum(s.attended)} prov="Source" delta={chip(s.attended, p?.attended)} tip="Distinct external people with an admitted + verified check-in on any day." />
        <KpiCard label="Show-up rate" value={fmtPct(d.showUp !== null ? d.showUp * 100 : null)} prov="Source" delta={chip(d.showUp, dp?.showUp)} tip="Confirmed people who attended ÷ confirmed. Total attended also includes walk-ins and unconfirmed people, so it is not divided by confirmed." />
        <KpiCard label="Marketing spend" value={fmtINR(s.spend)} prov="Source" delta={chip(s.spend, p?.spend, true)} tip="Sum of marketing_spend_inr (net posted, whole INR)." />
        <KpiCard label="Cost per attendee" value={fmtINR(d.costPerAttendee)} prov="Source" delta={chip(d.costPerAttendee, dp?.costPerAttendee, true)} tip="Marketing spend ÷ attended." />
      </div>

      <Panel title="Funnel" action={<ProvTag kind="Source" />}>
        <HorizontalFunnel s={s} prov="Source" />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Attendees vs target" action={<ProvTag kind="Source" />}>
          <Progress value={s.attended} max={s.target_attendees ?? 0} fmt={fmtNum} note="Target version effective at event start (Targets sheet)." />
        </Panel>
        <Panel title="Budget used" action={<ProvTag kind="Source" />}>
          <Progress value={s.spend} max={s.budget ?? 0} fmt={fmtINR} note="Approved marketing budget effective at event start." />
        </Panel>
        <Panel
          title={<span className="flex items-center gap-2">Projected final attendees <InfoTip>Method: registrations 14 days before the event ÷ share of final registrations the historical pace curve had reached at T‑14, × registration→attendance rate. Shown as a back-test against the actual result.</InfoTip></span>}
          action={<ProvTag kind="Simulated" />}
        >
          <div className="text-4xl font-bold tracking-tight">{fmtNum(projected)}</div>
          <p className="mt-2 text-sm text-muted-foreground">
            Projected at T‑14 from {fmtNum(snap14.data?.registered)} registrations ({fmtPct(paceAt14?.pct ?? null)} of final pace). Actual: <span className="font-semibold text-foreground">{fmtNum(s.attended)}</span>.
          </p>
        </Panel>
      </div>
    </div>
  );
}

function Overview2027() {
  const plan = useQuery(planSummaryQuery());
  const base = useQuery(summaryQuery());
  const weekly = useQuery(weeklyQuery());
  const historicalPace = useQuery(paceQuery());
  const ev = plan.data?.event;
  if (!ev) return <div className="text-muted-foreground">Loading…</div>;
  const s25 = base.data;
  const projected = s25?.attended ? s25.attended + (plan.data?.expected_added ?? 0) : null;
  // Simulated funnel: 2025 stage ratios (relative to attended) scaled to the projected attendees.
  const scale = s25 && s25.attended > 0 && projected ? projected / s25.attended : null;
  const sim: Summary | null = s25 && scale ? { ...s25, reach: s25.reach * scale, identified: s25.identified * scale, registered: s25.registered * scale, confirmed: s25.confirmed * scale, attended: projected ?? 0 } : null;
  const costPer = projected ? ev.marketing_budget / projected : null;
  const attendanceRate = s25 && s25.registered > 0 ? s25.attended / s25.registered : 0;
  const approvedWeekly = (weekly.data ?? []).filter((r) => r.source === "Actual" && r.status === "approved");
  const latestWeekly = approvedWeekly.at(-1);
  const previousWeekly = approvedWeekly.at(-2);
  const daysLeft = Math.max(1, Math.ceil((new Date(ev.start_date).getTime() - Date.now()) / 86400000));
  const registrationsNeeded = attendanceRate > 0 ? Math.max(0, ev.target_base / attendanceRate - (latestWeekly?.registrations_cum ?? 0)) : null;
  const requiredDaily = registrationsNeeded !== null ? registrationsNeeded / daysLeft : null;
  const actualDaily = latestWeekly && previousWeekly ? (latestWeekly.registrations_cum - previousWeekly.registrations_cum) / Math.max(1, Math.ceil((new Date(latestWeekly.week_ending).getTime() - new Date(previousWeekly.week_ending).getTime()) / 86400000)) : null;
  const historicalPoint = (historicalPace.data ?? []).filter((r) => r.days_before >= daysLeft).at(-1);
  const historicalRegistrationsAtSamePoint = historicalPoint && s25 ? s25.registered * historicalPoint.pct / 100 : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Overview" subtitle={`${ev.name} · ${ev.city} · ${ev.start_date} → ${ev.end_date} · ZENITH '27 plan – assumptions/simulated`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Target · expected" value={fmtNum(ev.target_expected)} prov="Assumed" delta={<span className="text-xs text-muted-foreground">base {fmtNum(ev.target_base)} · stretch {fmtNum(ev.target_stretch)}</span>} />
        <KpiCard label="Projected attendees" value={fmtNum(projected)} prov="Simulated" tip="2025 attended (source) + net expected added attendees from 2027 bets and reductions (assumed)." delta={<DeltaChip value={deltaPct(projected, s25?.attended ?? null)} label="vs 2025 actual" />} />
        <KpiCard label="Marketing budget" value={fmtINR(ev.marketing_budget)} prov="Assumed" delta={<span className="text-xs text-muted-foreground">{fmtINR(plan.data?.allocated)} allocated</span>} />
        <KpiCard label="Planned cost per attendee" value={fmtINR(costPer)} prov="Simulated" tip="Marketing budget ÷ projected attendees." delta={<DeltaChip value={deltaPct(costPer, s25 ? derive(s25).costPerAttendee : null)} invert label="vs 2025 actual" />} />
        <KpiCard label="Net expected added" value={`+${fmtNum(plan.data?.expected_added)}`} prov="Assumed" delta={<span className="text-xs text-muted-foreground">{fmtNum(plan.data?.bets)} bets, gross +{fmtNum(plan.data?.gross_added)}</span>} />
        <KpiCard label="Seat cap per day" value={fmtNum(ev.seat_cap_per_day)} prov="Assumed" delta={<span className="text-xs text-muted-foreground">Stay passes stop near the cap</span>} />
      </div>
      <Panel title="Registration pace to base target" action={<ProvTag kind="Simulated" />}>
        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Registrations needed / day" value={requiredDaily !== null ? fmtNum(Math.ceil(requiredDaily)) : "Not available"} prov="Assumed" tip="Remaining registrations needed for the base attendee target, divided by days remaining. Uses the historical registration-to-attendance rate." />
          <KpiCard label="Recent actual pace" value={actualDaily !== null ? fmtNum(Math.max(0, actualDaily)) + " / day" : "Awaiting weekly reports"} prov={latestWeekly ? "Source" : "Simulated"} tip="Calculated from the two latest approved weekly reporting entries. Until those exist, the actual pace cannot be calculated." />
          <KpiCard label="2025 pace at same lead time" value={historicalRegistrationsAtSamePoint !== null ? fmtNum(Math.round(historicalRegistrationsAtSamePoint)) : "Not available"} prov="Source" tip="Historical cumulative registrations at the equivalent number of days before the event, scaled to the 2025 total." />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{actualDaily === null ? "Enter and approve at least two weekly reports to compare the current registration rate with the required rate." : actualDaily >= (requiredDaily ?? 0) ? "Current weekly pace is at or above the required rate for the base target." : "Current weekly pace is below the required rate. Review the campaign mix and consider corrective actions."} Historical comparison is a reference curve, not a 2027 actual.</p>
      </Panel>
      <Panel title="Simulated funnel" action={<ProvTag kind="Simulated" />}>
        {sim ? <HorizontalFunnel s={sim} prov="Simulated" /> : <p className="text-sm text-muted-foreground">Import the 2025 source data to simulate the 2027 funnel from its conversion rates.</p>}
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Projected vs targets" action={<ProvTag kind="Simulated" />}>
          <Progress value={projected ?? 0} max={ev.target_stretch} fmt={fmtNum} note={`Base ${fmtNum(ev.target_base)} · expected ${fmtNum(ev.target_expected)} · stretch ${fmtNum(ev.target_stretch)}`} />
        </Panel>
        <Panel title="Budget allocated" action={<ProvTag kind="Assumed" />}>
          <Progress value={plan.data?.allocated ?? 0} max={ev.marketing_budget} fmt={fmtINR} note="Sum of bets and budget lines vs marketing budget." />
        </Panel>
      </div>
    </div>
  );
}

function HorizontalFunnel({ s, prov }: { s: Summary; prov: Provenance }) {
  const steps = [
    { label: "Reach", v: s.reach },
    { label: "Identified", v: s.identified },
    { label: "Registered", v: s.registered },
    { label: "Confirmed", v: s.confirmed },
    { label: "Attended", v: s.attended },
  ];
  const max = Math.max(...steps.map((x) => x.v), 1);
  return (
    <div className="grid gap-3 md:grid-cols-5" aria-label={`${prov} funnel`}>
      {steps.map((st, i) => {
        const prev = i > 0 ? steps[i - 1]!.v : null;
        const isAtt = st.label === "Attended" && s.confirmed_attended !== undefined;
        const conv = prev ? ((isAtt ? s.confirmed_attended! : st.v) / prev) * 100 : null;
        // log scale so reach does not dwarf the rest
        const h = Math.max(12, (Math.log10(st.v + 1) / Math.log10(max + 1)) * 100);
        return (
          <div key={st.label} className="rounded-xl bg-secondary/50 p-4">
            <div className="text-xs text-muted-foreground">{st.label}</div>
            <div className="mt-1 text-2xl font-bold">{fmtCompact(st.v)}</div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-card"><div className="h-full rounded-full bg-primary" style={{ width: `${h}%` }} /></div>
            <div className="mt-2 text-xs text-muted-foreground">{conv === null ? "Top of funnel" : isAtt ? `${fmtPct(conv)} show-up (confirmed who attended ÷ confirmed)` : `${fmtPct(conv)} from ${steps[i - 1]!.label.toLowerCase()}`}</div>
          </div>
        );
      })}
    </div>
  );
}

function Progress({ value, max, fmt, note }: { value: number; max: number; fmt: (n: number) => string; note: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-4xl font-bold tracking-tight">{fmt(value)}</span>
        <span className="text-sm text-muted-foreground">of {fmt(max)}</span>
      </div>
      <div className="mt-4 h-3 overflow-hidden rounded-full bg-secondary">
        <div className={pct > 100 ? "h-full rounded-full bg-warning" : "h-full rounded-full bg-primary"} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>{note}</span><span className="font-semibold text-foreground">{fmtPct(pct)}</span></div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="mx-auto max-w-xl py-24 text-center">
      <h1 className="text-2xl font-bold">No 2025 source data yet</h1>
      <p className="mt-2 text-muted-foreground">An admin needs to import Attendee_Dataset.xlsx on the Data page. You can still explore the 2027 plan from the switch at the top.</p>
      <Button asChild className="mt-6"><Link to="/data">Go to Data</Link></Button>
    </div>
  );
}
