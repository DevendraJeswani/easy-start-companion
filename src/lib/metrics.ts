import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Summary = {
  reach: number; spend: number; identified: number; registered: number; confirmed: number;
  attended: number; day1: number; day2: number; both_days: number; budget: number | null;
  confirmed_external?: number; confirmed_attended?: number; walk_ins?: number;
  target_attendees: number | null; target_registrations: number | null; target_identified: number | null;
  event_name: string | null; event_start: string | null; event_end: string | null;
  history_start: string | null; history_end: string | null;
};

export type PlanSummary = {
  event: {
    name: string; city: string; start_date: string; end_date: string; marketing_budget: number;
    target_base: number; target_expected: number; target_stretch: number; seat_cap_per_day: number;
  } | null;
  allocated: number; bets_budget: number; expected_added: number; gross_added: number; bets: number;
};

export type PaceRow = { days_before: number; cumulative: number; pct: number };

/** Derived ratios, all from the metric layer's raw counts. */
export function derive(s: Summary) {
  const div = (a: number, b: number) => (b > 0 ? a / b : null);
  return {
    // Headline show-up = confirmed people who attended ÷ confirmed (never total attended ÷ confirmed).
    showUp: div(s.confirmed_attended ?? 0, s.confirmed),
    costPerAttendee: div(s.spend, s.attended),
    costPerRegistration: div(s.spend, s.registered),
    identifiedRate: div(s.identified, s.reach),
    registeredRate: div(s.registered, s.identified),
    confirmedRate: div(s.confirmed, s.registered),
  };
}

export const summaryQuery = (to: string | null = null) =>
  queryOptions({
    queryKey: ["metrics_summary", to],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("metrics_summary", to ? { p_to: to } : {});
      if (error) throw error;
      return data as unknown as Summary;
    },
  });

export const planSummaryQuery = () =>
  queryOptions({
    queryKey: ["plan_summary"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("plan_summary");
      if (error) throw error;
      return data as unknown as PlanSummary;
    },
  });

export const paceQuery = () =>
  queryOptions({
    queryKey: ["registration_pace"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("registration_pace");
      if (error) throw error;
      return (data ?? []) as PaceRow[];
    },
  });

/**
 * Projected final attendees = attended so far ÷ share of final registrations that the
 * historical (2025) pace curve had reached at the same number of days before the event.
 */
export function projectFinal(attendedSoFar: number, daysBefore: number, pace: PaceRow[]): number | null {
  if (pace.length === 0) return null;
  const reached = pace.filter((p) => p.days_before >= daysBefore).at(-1);
  const share = reached ? reached.pct / 100 : 0;
  if (daysBefore <= 0) return attendedSoFar;
  return share > 0 ? attendedSoFar / share : null;
}
