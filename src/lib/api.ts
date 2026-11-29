// Typed API layer over the SQL functions/tables added in supabase/migrations. The generated Supabase types
// (src/integrations/supabase/types.ts) predate these, so calls go through a narrow untyped handle here.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Summary } from "@/lib/metrics";

type PgError = { message: string } | null;
type Loose = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: PgError }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
  functions: { invoke: (name: string, opts: { body: unknown }) => Promise<{ data: unknown; error: PgError & { context?: Response } | null }> };
};
const db = supabase as unknown as Loose;

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// ---------- types ----------
export type FunnelStage = { key: string; label: string; value: number; conversion_from_previous_pct: number | null };
export type EngagementBucket = { bucket: string; registered: number; attended: number; show_up_pct: number };
export type Funnel = {
  error?: string; basis: string; stages: FunnelStage[]; summary: Summary & { confirmed_external: number; confirmed_attended: number; walk_ins: number };
  show_up_pct: number; show_up_basis: string; attended_total: number; walk_ins: number; both_days_pct: number;
  biggest_leak: { step: string; drop_pct: number };
  engagement: { basis: string; buckets: EngagementBucket[] };
  spend_timing: { basis: string; total_spend: number; before_t30_spend: number; before_t30_pct: number };
  not_in_data: string[];
};
export type CampaignRow = {
  campaign_id: string; name: string; channel: string; owner_name: string; spend: number; reach: number; identified: number; registered: number;
  confirmed: number; attended: number; confirmed_attended: number; cost_per_attendee: number | null; cost_per_registration: number | null;
  show_up_registered_pct: number | null; show_up_confirmed_pct: number | null; identified_to_registered_pct: number | null;
};
export type ChannelGroup = {
  group: string; spend: number; reach: number; registered: number; confirmed: number; attended: number; cost_per_attendee: number | null;
  show_up_registered_pct: number | null; show_up_confirmed_pct: number | null; campaign_show_up_range_pct: [number, number]; members: string[];
};
export type CampaignMetrics = { basis: string; campaigns: CampaignRow[]; groups: ChannelGroup[]; unattributed: { attended: number; note: string }; not_in_data: string[] };
export type PaceRow = { days_before: number; cumulative: number; pct: number };
export type PaceVsTarget = {
  error?: string; missing_data?: string[]; basis: string; as_of: string; days_before_event: number; gate: string | null; data_week: string; data_source: string;
  registrations_cum: number; curve_pct: number; actual_pct_of_expected_goal: number; gap_pts: number;
  registration_goals: { base: number; expected: number; stretch: number }; lines_at_this_date: { base: number; expected: number; stretch: number };
  position: string; rule_verdict: "scale" | "change" | "release_reserve_and_local_push"; attendees_per_registrant_2025: number;
  run_rate_forecast: number; forecast_recovery_assumed: number; forecast_attendees: number; targets: { base: number; expected: number; stretch: number };
  forecast_vs_expected: number; forecast_vs_base: number; seat_cap_per_day: number; assumptions: string[];
};
export type Gate = { code: string; title: string; gate_date: string; criteria: string; threshold_pct: number | null; actual_pct: number | null; status: "met" | "missed" | "upcoming" | "checkpoint" | "no_data"; days_to_gate: number };
export type GateStatus = { error?: string; basis: string; as_of: string; gates: Gate[] };
export type BudgetLine = { name: string; kind: string; budget: number; expected_added: number; planned_cost_per_added_attendee: number | null };
export type Budget = {
  basis: string; budget_2027: number; allocated: number; unallocated: number; spent_to_date_2027: number | null; reserve: number; lines: BudgetLine[];
  spend_2025: { total_spend: number; before_t30_pct: number }; spend_2025_by_campaign: { campaign: string; spend: number }[];
};
export type Simulation = {
  error?: string; basis: string; from: string; to: string; amount: number; feasible: boolean; before: { from_budget: number; to_budget: number }; after: { from_budget: number; to_budget: number };
  planned_cost_per_added_attendee: number | null; observed_2025_cost_per_attendee: number | null; expected_added_attendees: number | null; optimistic_added_attendees: number | null;
  forecast_before: number | null; forecast_after: number | null; notes: string[]; assumptions: string[];
};
export type BetEval = { error?: string; bet: string; metric: string; metric2: string | null; checkpoint: string; verdict: "scale" | "change" | "stop"; action: string; value: number; value2: number | null; basis: string };
export type Threshold = { bet: string; metric: string; metric2: string | null; direction: string; scale_at: number | null; stop_at: number | null; scale2_at: number | null; stop2_at: number | null; checkpoint: string; scale_text: string; change_text: string; stop_text: string };
export type Task = {
  id: string; title: string; description: string | null; status: "todo" | "in_progress" | "blocked" | "done"; priority: string; due_date: string | null;
  assigned_to: string | null; source: "manual" | "ai"; proposal_id: string | null; plan_item_id: string | null; created_at: string;
};
export type Profile = { id: string; email: string | null; full_name: string | null; reporting_manager_id: string | null };
export type AdminAccessRequest = { id: string; email: string; status: "pending" | "approved" | "rejected"; requested_at: string; reviewed_at: string | null; reviewed_by: string | null };
export type Proposal = {
  id: string; kind: "create_task" | "reallocate_budget"; title: string; rationale: string | null; payload: Record<string, unknown>; status: "pending" | "approved" | "rejected";
  proposed_by: string | null; decided_by: string | null; decided_at: string | null; created_at: string;
};
export type Activity = { id: number; at: string; actor_email: string | null; action: string; summary: string };
export type WeeklyMetric = { id: string; week_ending: string; registrations_cum: number; identified_cum: number | null; spend_cum: number | null; source: "Actual" | "Simulated"; notes: string | null; reporting_owner: string | null; assigned_manager_id: string | null; status: "pending" | "approved" | "rejected"; submitted_by: string | null; approved_by: string | null; approved_at: string | null };
export type WeeklySubmission = { id: string; week_ending: string; registrations_cum: number; spend_cum: number | null; reporting_owner: string; submitted_by: string; assigned_manager_id: string; status: "pending" | "approved" | "rejected"; created_at: string };
export type ReportingManager = { id: string; label: string };
export type CopilotAnswer = {
  conversation_id: string; reply: string; citations: { id: string; tool: string; args: Record<string, unknown>; provenance: "Source" | "Assumed" | "Simulated" }[];
  assumptions: string[]; missing_data: string[];
  proposed_action?: { proposal_id: string; kind: string; title: string; payload: Record<string, unknown>; can_confirm: boolean };
  grounding?: { ungrounded_numbers: string[]; tool_calls: number }; provider?: string;
};

// ---------- queries ----------
export const funnelQuery = (campaign: string | null = null) => queryOptions({ queryKey: ["funnel", campaign], queryFn: () => call<Funnel>("get_funnel", { p_campaign: campaign }) });
export const campaignMetricsQuery = () => queryOptions({ queryKey: ["campaign_metrics"], queryFn: () => call<CampaignMetrics>("get_campaign_metrics", {}) });
export const paceCurveQuery = () => queryOptions({ queryKey: ["pace_curve"], queryFn: () => call<PaceRow[]>("registration_pace") });
export const paceVsTargetQuery = (gate: string | null) => queryOptions({ queryKey: ["pace_vs_target", gate], queryFn: () => call<PaceVsTarget>("get_pace_vs_target", { p_gate: gate }) });
export const gateStatusQuery = () => queryOptions({ queryKey: ["gate_status"], queryFn: () => call<GateStatus>("get_gate_status", {}) });
export const budgetQuery = () => queryOptions({ queryKey: ["budget"], queryFn: () => call<Budget>("get_budget", {}) });
export const simulate = (from: string, to: string, amount: number, gate: string | null) =>
  call<Simulation>("simulate_reallocation", { p_from: from, p_to: to, p_amount: amount, p_gate: gate });
export const evaluateBet = (bet: string, value: number, value2: number | null) => call<BetEval>("evaluate_bet", { p_bet: bet, p_value: value, p_value2: value2 });

export const thresholdsQuery = () => queryOptions({ queryKey: ["thresholds"], queryFn: async () => { const { data, error } = await db.from("plan_thresholds").select("*"); if (error) throw new Error(error.message); return (data ?? []) as Threshold[]; } });
export const tasksQuery = () => queryOptions({ queryKey: ["tasks"], queryFn: async () => { const { data, error } = await db.from("tasks").select("*").order("due_date", { ascending: true, nullsFirst: false }); if (error) throw new Error(error.message); return (data ?? []) as Task[]; } });
export const profilesQuery = () => queryOptions({ queryKey: ["profiles"], queryFn: async () => { const { data, error } = await db.from("profiles").select("id,email,full_name,reporting_manager_id").order("email"); if (error) throw new Error(error.message); return (data ?? []) as Profile[]; } });
export const adminAccessRequestsQuery = () => queryOptions({ queryKey: ["admin_access_requests"], queryFn: async () => { const { data, error } = await db.from("admin_access_requests").select("*").order("requested_at", { ascending: false }).limit(100); if (error) throw new Error(error.message); return (data ?? []) as AdminAccessRequest[]; } });
export const proposalsQuery = () => queryOptions({ queryKey: ["proposals"], queryFn: async () => { const { data, error } = await db.from("ai_proposals").select("*").order("created_at", { ascending: false }).limit(50); if (error) throw new Error(error.message); return (data ?? []) as Proposal[]; } });
export const activityQuery = () => queryOptions({ queryKey: ["activity"], queryFn: async () => { const { data, error } = await db.from("activity_log").select("id,at,actor_email,action,summary").order("at", { ascending: false }).limit(60); if (error) throw new Error(error.message); return (data ?? []) as Activity[]; } });
export const weeklyQuery = () => queryOptions({ queryKey: ["weekly"], queryFn: async () => { const { data, error } = await db.from("weekly_metrics").select("*").order("week_ending"); if (error) throw new Error(error.message); return (data ?? []) as WeeklyMetric[]; } });
export const weeklySubmissionsQuery = () => queryOptions({ queryKey: ["weekly_submissions"], queryFn: async () => { const { data, error } = await db.from("weekly_report_submissions").select("*").order("created_at", { ascending: false }); if (error) throw new Error(error.message); return (data ?? []) as WeeklySubmission[]; } });
export const reportingManagersQuery = () => queryOptions({ queryKey: ["reporting_managers"], queryFn: () => call<ReportingManager[]>("list_reporting_managers") });
export const userRolesQuery = () => queryOptions({ queryKey: ["user_roles"], queryFn: async () => { const { data, error } = await db.from("user_roles").select("user_id,role"); if (error) throw new Error(error.message); return (data ?? []) as { user_id: string; role: "admin" | "manager" | "member" }[]; } });
export const planItemsQuery = () => queryOptions({ queryKey: ["plan_items_all"], queryFn: async () => { const { data, error } = await db.from("plan_items").select("id,name,kind").order("sort"); if (error) throw new Error(error.message); return (data ?? []) as { id: string; name: string; kind: string }[]; } });

// ---------- mutations ----------
async function must<T>(p: PromiseLike<{ data: T; error: PgError }>): Promise<T> { const { data, error } = await p; if (error) throw new Error(error.message); return data; }
export const createTask = (t: Partial<Task> & { title: string }) => must(db.from("tasks").insert(t));
export const updateTaskStatus = (id: string, status: Task["status"]) => must(db.from("tasks").update({ status }).eq("id", id));
export const approveProposal = (id: string) => call<{ proposal_id: string; task_id: string | null }>("approve_proposal", { p_id: id });
export const rejectProposal = (id: string, reason?: string) => call<null>("reject_proposal", { p_id: id, p_reason: reason ?? null });
export const createProposal = (kind: Proposal["kind"], title: string, payload: Record<string, unknown>, rationale: string) => call<string>("create_proposal", { p_kind: kind, p_title: title, p_payload: payload, p_rationale: rationale });
export const setRole = (user: string, role: "admin" | "manager" | "member") => call<null>("admin_set_role", { p_user: user, p_role: role });
export const reviewAdminAccessRequest = (id: string, status: "approved" | "rejected", reviewer: string) => must(db.from("admin_access_requests").update({ status, reviewed_by: reviewer, reviewed_at: new Date().toISOString() }).eq("id", id));
export const submitWeeklyReport = (w: { week_ending: string; registrations_cum: number; spend_cum?: number | null; manager_id?: string | null }) =>
  call<{ id: string; status: "pending" | "approved" }>("submit_weekly_report", {
    p_week_ending: w.week_ending, p_registrations_cum: w.registrations_cum,
    p_spend_cum: w.spend_cum ?? null, p_manager: w.manager_id ?? null,
  });
export const decideWeeklyReport = (id: string, approve: boolean) =>
  call<null>("decide_weekly_report", { p_id: id, p_approve: approve });
export const setReportingManager = (user: string, manager: string | null) =>
  call<null>("set_reporting_manager", { p_user: user, p_manager: manager });

export async function askCopilot(message: string, conversationId: string | null): Promise<CopilotAnswer> {
  const { data, error } = await db.functions.invoke("copilot", { body: { message, conversation_id: conversationId } });
  if (error) {
    let detail = error.message;
    try { const j = (await error.context?.json()) as { error?: string } | undefined; if (j?.error) detail = j.error; } catch { /* keep message */ }
    throw new Error(detail);
  }
  return data as CopilotAnswer;
}
export const conversationQuery = (id: string | null) => queryOptions({
  queryKey: ["conversation", id], enabled: !!id,
  queryFn: async () => { const { data, error } = await db.from("ai_messages").select("id,role,content,payload,created_at").eq("conversation_id", id).order("created_at"); if (error) throw new Error(error.message); return (data ?? []) as { id: string; role: "user" | "assistant"; content: string; payload: Omit<CopilotAnswer, "conversation_id" | "reply"> | null }[]; },
});
