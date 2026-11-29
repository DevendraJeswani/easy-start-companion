import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Trophy, TriangleAlert, Info } from "lucide-react";
import { budgetQuery, campaignMetricsQuery, createProposal, funnelQuery, simulate, type CampaignRow, type Simulation } from "@/lib/api";
import { prioritise, topAndBottom, type Priority } from "@/lib/analysis";
import { canEdit, meQuery } from "@/lib/roles";
import { fmtINR, fmtNum, fmtPct } from "@/lib/format";
import { InfoTip, PageHeader, Panel, ProvTag } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDataset } from "@/lib/dataset";
import { planSummaryQuery } from "@/lib/metrics";

export const Route = createFileRoute("/_authenticated/campaigns")({
  head: () => ({
    meta: [
      { title: "Campaigns · ZENITH Growth Center" },
      { name: "description", content: "Campaigns for the ZENITH growth campaign." },
      { property: "og:title", content: "Campaigns · ZENITH Growth Center" },
      { property: "og:description", content: "Campaigns for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CampaignsPage,
});

const PRIORITY_STYLE: Record<Priority, string> = {
  scale: "bg-success-soft text-success", fix: "bg-warning-soft text-warning", retarget: "bg-destructive-soft text-destructive", watch: "bg-secondary text-secondary-foreground",
};
const PRIORITY_LABEL: Record<Priority, string> = { scale: "Scale", fix: "Fix cost", retarget: "Retarget / cut", watch: "Watch" };

function CampaignsPage() {
  const { dataset } = useDataset();
  const m = useQuery(campaignMetricsQuery());
  const plan = useQuery(planSummaryQuery());
  if (dataset === "2027") return <PlanCampaigns />;
  const [open, setOpen] = useState<CampaignRow | null>(null);
  if (m.isLoading) return <div className="p-8 text-muted-foreground">Loading campaigns…</div>;
  if (m.error || !m.data) return <div className="mx-auto max-w-xl py-24 text-center"><h1 className="text-2xl font-bold">No campaign data yet</h1><p className="mt-2 text-muted-foreground">Import the 2025 dataset on the Data page (admin).</p></div>;
  const d = m.data;
  const totalSpend = d.campaigns.reduce((a, c) => a + c.spend, 0), totalAtt = d.campaigns.reduce((a, c) => a + c.attended, 0) + d.unattributed.attended;
  const avg = totalAtt > 0 ? totalSpend / totalAtt : 0;
  const { top, bottom } = topAndBottom(d.campaigns);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Campaigns" subtitle={`CampusFest 2025 (Source). Average cost per attendee ${fmtINR(avg)} across all spend, including ${fmtNum(d.unattributed.attended)} unattributed walk-ins.`} />

      <div className="grid gap-4 md:grid-cols-2">
        {top && <Panel title={<span className="flex items-center gap-2"><Trophy className="h-4 w-4 text-success" /> Top performer</span>} action={<ProvTag kind="Source" />}>
          <div className="text-2xl font-bold">{top.name}</div>
          <p className="mt-1 text-sm text-muted-foreground">{fmtINR(top.cost_per_attendee)} per attendee, {fmtPct(top.show_up_registered_pct)} of registered attended.</p>
        </Panel>}
        {bottom && <Panel title={<span className="flex items-center gap-2"><TriangleAlert className="h-4 w-4 text-destructive" /> Underperformer</span>} action={<ProvTag kind="Source" />}>
          <div className="text-2xl font-bold">{bottom.name}</div>
          <p className="mt-1 text-sm text-muted-foreground">{fmtINR(bottom.cost_per_attendee)} per attendee, {fmtPct(bottom.show_up_registered_pct)} of registered attended.</p>
        </Panel>}
      </div>

      <Panel title={<span className="flex items-center gap-2">Channel groups <InfoTip>"Paid" = Paid Social + Creator Partners combined. "Partner channels" = the 5 non-paid campaigns. Each campaign is shown separately below. Show-up is shown on both bases.</InfoTip></span>} action={<ProvTag kind="Source" />}>
        <div className="grid gap-4 md:grid-cols-2">
          {d.groups.map((g) => (
            <div key={g.group} className="rounded-xl border p-4">
              <div className="font-semibold">{g.group}</div>
              <div className="mt-2 grid grid-cols-3 gap-3 text-sm">
                <div><div className="text-xs text-muted-foreground">Cost / attendee</div><div className="text-xl font-bold">{fmtINR(g.cost_per_attendee)}</div></div>
                <div><div className="text-xs text-muted-foreground">Show-up (of registered)</div><div className="text-xl font-bold">{fmtPct(g.show_up_registered_pct)}</div></div>
                <div><div className="text-xs text-muted-foreground">Show-up (of confirmed)</div><div className="text-xl font-bold">{fmtPct(g.show_up_confirmed_pct)}</div></div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{fmtINR(g.spend)} spend · {fmtNum(g.attended)} attended · campaigns' show-up {g.campaign_show_up_range_pct[0]}–{g.campaign_show_up_range_pct[1]}% of registered</p>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="All campaigns" action={<ProvTag kind="Source" />}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-2">Campaign</th><th>Channel</th><th className="text-right">Spend</th><th className="text-right">Registered</th><th className="text-right">Attended</th><th className="text-right">₹ / attendee</th><th className="text-right">Show-up (reg.)</th><th className="text-right">Show-up (conf.)</th><th>Priority</th></tr></thead>
            <tbody>
              {d.campaigns.map((c) => {
                const p = prioritise(c, avg);
                return (
                  <tr key={c.campaign_id} className="cursor-pointer border-t hover:bg-secondary/50" onClick={() => setOpen(c)}>
                    <td className="py-2.5 font-medium">{c.name}</td><td className="text-muted-foreground">{c.channel}</td>
                    <td className="text-right tabular-nums">{fmtINR(c.spend)}</td><td className="text-right tabular-nums">{fmtNum(c.registered)}</td><td className="text-right tabular-nums">{fmtNum(c.attended)}</td>
                    <td className="text-right font-semibold tabular-nums">{fmtINR(c.cost_per_attendee)}</td><td className="text-right tabular-nums">{fmtPct(c.show_up_registered_pct)}</td><td className="text-right tabular-nums">{fmtPct(c.show_up_confirmed_pct)}</td>
                    <td><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLE[p.priority]}`}>{PRIORITY_LABEL[p.priority]}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{d.basis}. Priority rule: cheaper than the average ({fmtINR(avg)}) and ≥75% show-up → Scale; reliable but costly → Fix cost; costly and &lt;60% show-up → Retarget/cut; else Watch. Click a row for detail.</p>
      </Panel>

      <BudgetSimulator />
      <CampaignDrawer c={open} avg={avg} onClose={() => setOpen(null)} />
    </div>
  );
}

function CampaignDrawer({ c, avg, onClose }: { c: CampaignRow | null; avg: number; onClose: () => void }) {
  const f = useQuery({ ...funnelQuery(c?.campaign_id ?? null), enabled: !!c });
  const p = c ? prioritise(c, avg) : null;
  return (
    <Sheet open={!!c} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {c && p && (
          <>
            <SheetHeader><SheetTitle>{c.name}</SheetTitle><SheetDescription>{c.channel} · owner {c.owner_name} · 2025 (Source)</SheetDescription></SheetHeader>
            <div className="mt-4 space-y-4 text-sm">
              <div className={`rounded-xl p-3 ${PRIORITY_STYLE[p.priority]}`}><b>{PRIORITY_LABEL[p.priority]}.</b> {p.why}</div>
              <dl className="grid grid-cols-2 gap-3">
                {[["Spend", fmtINR(c.spend)], ["Reach (reported)", fmtNum(c.reach)], ["Identified", fmtNum(c.identified)], ["Registered", fmtNum(c.registered)], ["Confirmed", fmtNum(c.confirmed)], ["Attended", fmtNum(c.attended)], ["Cost / registration", fmtINR(c.cost_per_registration)], ["Identified → registered", fmtPct(c.identified_to_registered_pct)]].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-secondary/50 p-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></div>
                ))}
              </dl>
              {f.data && !f.data.error && (
                <div>
                  <div className="mb-2 font-semibold">Funnel for this campaign</div>
                  {f.data.stages.map((s) => <div key={s.key} className="flex justify-between border-t py-1.5"><span>{s.label.split(" (")[0]}</span><span className="tabular-nums">{fmtNum(s.value)}{s.conversion_from_previous_pct !== null && <span className="ml-2 text-xs text-muted-foreground">{fmtPct(s.conversion_from_previous_pct)}</span>}</span></div>)}
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function PlanCampaigns() {
  const b = useQuery(budgetQuery());
  return <div className="mx-auto max-w-7xl space-y-6"><PageHeader title="Campaign plan · 2027" subtitle="Forward-looking budget allocations and expected attendee contribution. Values are Assumed until actual campaign data is entered." /><Panel title="Planned campaign allocations" action={<ProvTag kind="Assumed" />}>
    {(b.data?.lines ?? []).length ? <div className="space-y-3">{b.data!.lines.map((line) => <div key={line.name} className="rounded-xl border p-4"><div className="flex items-center justify-between gap-3"><b>{line.name}</b><b>{fmtINR(line.budget)}</b></div><div className="mt-1 text-sm text-muted-foreground">Expected added attendees: +{fmtNum(line.expected_added)} · planned cost per added attendee: {fmtINR(line.planned_cost_per_added_attendee)}</div></div>)}</div> : <p className="text-sm text-muted-foreground">No 2027 campaign allocations are configured yet. Add plan assumptions before evaluating campaign performance.</p>}
  </Panel><BudgetSimulator /></div>;
}

function BudgetSimulator() {
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery());
  const budget = useQuery(budgetQuery());
  const [from, setFrom] = useState("Scale-up reserve");
  const [to, setTo] = useState("Referral squads");
  const [amount, setAmount] = useState(10000);
  const sim = useMutation({ mutationFn: () => simulate(from, to, amount, null) });
  const propose = useMutation({
    mutationFn: (s: Simulation) => createProposal("reallocate_budget", `Move ₹${s.amount} from ${s.from} to ${s.to}`, { from: s.from, to: s.to, amount: s.amount, simulation: { expected_added_attendees: s.expected_added_attendees, optimistic_added_attendees: s.optimistic_added_attendees, forecast_after: s.forecast_after } }, "Proposed from the budget simulator."),
    onSuccess: () => { toast.success("Sent to the approval queue (Tasks → Proposals)"); qc.invalidateQueries({ queryKey: ["proposals"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const lines = budget.data?.lines ?? [];
  const src = lines.find((l) => l.name === from);
  const s = sim.data;
  return (
    <Panel title={<span className="flex items-center gap-2">Budget simulator (2027) <Popover><PopoverTrigger asChild><button type="button" aria-label="About budget simulator" className="rounded-full p-1 text-muted-foreground hover:bg-secondary"><Info className="h-4 w-4" /></button></PopoverTrigger><PopoverContent align="start"><p className="text-sm font-semibold">What does this do?</p><p className="mt-1 text-sm text-muted-foreground">Test how moving budget between planned campaigns could affect expected registrations and attendance. A simulation does not change the approved budget. You can submit a proposal for an Admin or Manager to review.</p></PopoverContent></Popover></span>} action={<ProvTag kind="Simulated" />}>
      {!lines.length ? <p className="text-sm text-muted-foreground">The 2027 plan is not loaded.</p> : (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div><div className="mb-1 text-xs text-muted-foreground">Move from</div>
              <Select value={from} onValueChange={setFrom}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{lines.filter((l) => l.budget > 0).map((l) => <SelectItem key={l.name} value={l.name}>{l.name} ({fmtINR(l.budget)})</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-muted-foreground">Move to</div>
              <Select value={to} onValueChange={setTo}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{lines.filter((l) => l.name !== from).map((l) => <SelectItem key={l.name} value={l.name}>{l.name}</SelectItem>)}</SelectContent></Select></div>
            <div><div className="mb-1 text-xs text-muted-foreground">Amount: {fmtINR(amount)}</div>
              <Slider min={1000} max={Math.max(1000, src?.budget ?? 50000)} step={1000} value={[Math.min(amount, src?.budget ?? 50000)]} onValueChange={(v) => setAmount(v[0] ?? 1000)} className="mt-3" /></div>
          </div>
          <Button onClick={() => sim.mutate()} disabled={sim.isPending || from === to}>{sim.isPending ? "Simulating…" : "Simulate"}</Button>
          {sim.error && <p className="text-sm text-destructive">{(sim.error as Error).message}</p>}
          {s && (s.error ? <p className="text-sm text-destructive">{s.error}</p> : (
            <div className="rounded-xl border bg-secondary/40 p-4 text-sm">
              <p className="font-semibold">Moving {fmtINR(s.amount)} from {s.from} to {s.to} adds about {fmtNum(s.expected_added_attendees)} attendees (planned yield {fmtINR(s.planned_cost_per_added_attendee)} per added attendee).</p>
              <p className="mt-1 text-muted-foreground">Optimistic case at the 2025 channel rate ({fmtINR(s.observed_2025_cost_per_attendee)} per attendee): {fmtNum(s.optimistic_added_attendees)}. {s.forecast_before !== null && <>Forecast {fmtNum(s.forecast_before)} → {fmtNum(s.forecast_after)}.</>}</p>
              <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">{[...s.notes, ...s.assumptions].map((n) => <li key={n}>{n}</li>)}</ul>
              {canEdit(me?.role) && s.feasible && <Button className="mt-3" size="sm" variant="secondary" onClick={() => propose.mutate(s)} disabled={propose.isPending}><ArrowUpRight className="h-4 w-4" /> Send to approval queue</Button>}
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
