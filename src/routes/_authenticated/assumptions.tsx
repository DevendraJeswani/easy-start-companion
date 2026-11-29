import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Panel, ProvTag } from "@/components/zenith/ui";
import { fmtINR, fmtNum } from "@/lib/format";
import { planSummaryQuery } from "@/lib/metrics";
import { meQuery } from "@/lib/roles";
import { useAdminPreview } from "@/components/zenith/admin-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/assumptions")({
  head: () => ({
    meta: [
      { title: "Assumptions · ZENITH Growth Center" },
      { name: "description", content: "Every 2027 plan assumption in one place." },
      { property: "og:title", content: "Assumptions · ZENITH Growth Center" },
      { property: "og:description", content: "Every 2027 plan assumption in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Assumptions,
});

function Assumptions() {
  const plan = useQuery(planSummaryQuery());
  const { isPreview, requestAdminAction } = useAdminPreview();
  const { data: me } = useQuery(meQuery());
  const qc = useQueryClient();
  const [targets, setTargets] = useState<{target_base:string;target_expected:string;target_stretch:string;marketing_budget:string;seat_cap_per_day:string}|null>(null);
  const saveTargets = useMutation({ mutationFn: async () => { if (!targets) return; const { error } = await supabase.from("plan_event").update({ target_base:Number(targets.target_base), target_expected:Number(targets.target_expected), target_stretch:Number(targets.target_stretch), marketing_budget:Number(targets.marketing_budget), seat_cap_per_day:Number(targets.seat_cap_per_day) }).eq("id",1); if(error) throw error; }, onSuccess:()=>{toast.success("2027 targets updated"); qc.invalidateQueries(); setTargets(null);}, onError:(e:Error)=>toast.error(e.message) });
  const items = useQuery({
    queryKey: ["plan_items"],
    queryFn: async () => (await supabase.from("plan_items").select("*").order("sort")).data ?? [],
  });
  const gates = useQuery({
    queryKey: ["plan_gates"],
    queryFn: async () => (await supabase.from("plan_gates").select("*").order("sort")).data ?? [],
  });
  const ev = plan.data?.event;
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader title="Assumptions" subtitle="ZENITH '27 plan – assumptions/simulated. Nothing here is observed data." />
      {ev && (
        <Panel title="Event & targets" action={<ProvTag kind="Assumed" />}>
          <dl className="grid gap-4 sm:grid-cols-4">
            {[
              ["Event", `${ev.name}, ${ev.city}`],
              ["Dates", `${ev.start_date} → ${ev.end_date}`],
              ["Marketing budget", fmtINR(ev.marketing_budget)],
              ["Seat cap / day", fmtNum(ev.seat_cap_per_day)],
              ["Target · base", fmtNum(ev.target_base)],
              ["Target · expected", fmtNum(ev.target_expected)],
              ["Target · stretch", fmtNum(ev.target_stretch)],
              ["Allocated", fmtINR(plan.data?.allocated)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-secondary/50 p-4"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 text-lg font-semibold">{v}</dd></div>
            ))}
          </dl>
          {(me?.role === "admin" || isPreview) && <div className="mt-5 border-t pt-4"><div className="mb-3 font-semibold">Edit 2027 planning targets <span className="text-xs font-normal text-muted-foreground">{isPreview ? "Admin preview · Changes require approval" : "Admin only · Assumed values"}</span></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {([["target_base","Base attendees",ev.target_base],["target_expected","Expected attendees",ev.target_expected],["target_stretch","Stretch attendees",ev.target_stretch],["marketing_budget","Marketing budget (₹)",ev.marketing_budget],["seat_cap_per_day","Seat cap / day",ev.seat_cap_per_day]] as const).map(([key,label,value])=><label key={key} className="grid gap-1 text-xs text-muted-foreground">{label}<Input type="number" min="0" value={targets?.[key] ?? String(value)} onChange={e=>setTargets(old=>({...old,target_base:old?.target_base??String(ev.target_base),target_expected:old?.target_expected??String(ev.target_expected),target_stretch:old?.target_stretch??String(ev.target_stretch),marketing_budget:old?.marketing_budget??String(ev.marketing_budget),seat_cap_per_day:old?.seat_cap_per_day??String(ev.seat_cap_per_day),[key]:e.target.value}))}/></label>)}
            </div>
            <div className="mt-3 flex justify-end"><Button variant="outline" size="sm" onClick={()=>setTargets(null)} disabled={!targets}>Cancel</Button><Button size="sm" className="ml-2" onClick={()=>{ if (isPreview) requestAdminAction(); else saveTargets.mutate(); }} disabled={!targets||saveTargets.isPending||Number(targets.target_base)>Number(targets.target_expected)||Number(targets.target_expected)>Number(targets.target_stretch)}>Save targets</Button></div>
          </div>}
        </Panel>
      )}
      <Panel title="Bets and budget lines" action={<ProvTag kind="Assumed" />}>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2">Item</th><th>Type</th><th>Owner</th><th className="text-right">Budget</th><th className="text-right">Expected attendees</th><th>Status</th></tr></thead>
          <tbody>
            {(items.data ?? []).map((i) => (
              <tr key={i.id} className="border-t">
                <td className="py-3"><div className="font-medium">{i.name}</div><div className="text-xs text-muted-foreground">{i.description}</div></td>
                <td className="capitalize">{i.kind.replace("_", " ")}</td>
                <td>{i.owner ?? "–"}</td>
                <td className="text-right">{fmtINR(i.budget)}</td>
                <td className="text-right">{i.expected_added > 0 ? "+" : ""}{fmtNum(i.expected_added)}</td>
                <td><span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs capitalize">{i.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="Gates" action={<ProvTag kind="Assumed" />}>
        <ol className="grid gap-3 md:grid-cols-5">
          {(gates.data ?? []).map((g) => (
            <li key={g.id} className="rounded-xl border p-4">
              <div className="text-xs font-semibold text-primary">{g.code} · {g.gate_date}</div>
              <div className="mt-1 font-semibold">{g.title}</div>
              <div className="mt-1 text-xs text-muted-foreground">{g.criteria}</div>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
