// Small, pure decision helpers used by the Campaigns page. They only compare values that SQL already computed.
import type { CampaignRow } from "@/lib/api";

export type Priority = "scale" | "fix" | "retarget" | "watch";

/**
 * Prioritisation framework (documented in the README):
 *  - Efficiency  = cost per attendee vs the all-campaign average.
 *  - Reliability = show-up of registered people.
 *  Cheap and reliable → Scale · Reliable but costly → Fix cost · Costly and unreliable → Retarget/cut · otherwise Watch.
 */
export function prioritise(c: Pick<CampaignRow, "cost_per_attendee" | "show_up_registered_pct">, avgCostPerAttendee: number): { priority: Priority; why: string } {
  const cpa = c.cost_per_attendee, su = c.show_up_registered_pct;
  if (cpa === null || su === null) return { priority: "watch", why: "Not enough data (no attendees attributed)." };
  const cheap = cpa <= avgCostPerAttendee, reliable = su >= 75;
  if (cheap && reliable) return { priority: "scale", why: `Cheaper than average (₹${cpa} vs ₹${Math.round(avgCostPerAttendee)}) and ${su}% of registered attended.` };
  if (!cheap && reliable) return { priority: "fix", why: `Reliable (${su}% show-up) but costs ₹${cpa} per attendee vs ₹${Math.round(avgCostPerAttendee)} average: reduce cost.` };
  if (!cheap && su < 60) return { priority: "retarget", why: `Costly (₹${cpa}) and only ${su}% of registered attended: cut broad spend, keep retargeting.` };
  return { priority: "watch", why: `Mixed signals (₹${cpa} per attendee, ${su}% show-up).` };
}

export function topAndBottom(rows: CampaignRow[]) {
  const ranked = rows.filter((r) => r.cost_per_attendee !== null).sort((a, b) => (a.cost_per_attendee ?? 0) - (b.cost_per_attendee ?? 0));
  return { top: ranked[0] ?? null, bottom: ranked.at(-1) ?? null };
}
