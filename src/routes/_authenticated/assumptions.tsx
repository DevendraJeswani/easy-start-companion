import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Panel, ProvTag } from "@/components/zenith/ui";
import { fmtINR, fmtNum } from "@/lib/format";
import { planSummaryQuery } from "@/lib/metrics";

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
