// Typed tools the copilot may call. Each maps to a SQL function (all arithmetic happens in SQL) and carries provenance.
import type { ToolSpec } from "./llm.ts";

export type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<unknown>;
export type Provenance = "Source" | "Assumed" | "Simulated";
export type ToolCtx = { rpc: Rpc; conversationId?: string | null; role: "admin" | "manager" | "member" };

type Tool = {
  spec: ToolSpec;
  provenance: Provenance;
  run: (args: Record<string, any>, ctx: ToolCtx) => Promise<unknown>;
};

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });

// What the dataset cannot answer. The copilot must say so instead of guessing.
export const NOT_IN_DATA: Record<string, string> = {
  college: "The dataset has no college or institution field for people.",
  city: "The dataset has no city or location field for people.",
  referral_codes: "There are no referral codes; 'Student Referrals' is only a campaign (acquisition source), not code-level tracking.",
  reconfirmation_replies: "Reconfirmation replies are not recorded; only status versions (interested, confirmed, cancelled, waitlisted) exist.",
  ticket_prices: "Ticket prices and revenue are not in the data, so revenue or ROI per ticket cannot be computed.",
};

export const TOOLS: Record<string, Tool> = {
  get_role_permissions: {
    provenance: "Source",
    spec: { name: "get_role_permissions", description: "Return the signed-in user's effective application permissions. Use for questions about what the current user can view, edit, approve, import, reset or administer. These are enforced application rules, not historical activity.", parameters: { type: "object", properties: {} } },
    run: (_a, c) => {
      const common = ["View campaign dashboards and historical source metrics", "Ask the AI assistant questions about data available to their role"];
      const permissions = c.role === "admin"
        ? [...common, "Edit historical source data with a required reason and audit record", "Import or reset datasets", "Manage users, roles and reporting-manager assignments", "Edit targets, budget and thresholds", "Review and approve/reject reporting submissions"]
        : c.role === "manager"
        ? [...common, "Manage campaign execution tasks", "Submit or correct recent weekly reporting entries within the permitted window", "Approve/reject submissions assigned to this manager", "Confirm eligible AI-proposed tasks and budget actions"]
        : [...common, "Update the status of tasks assigned to this member", "Submit weekly reports to the assigned reporting manager for approval"];
      const restricted = c.role === "admin"
        ? []
        : c.role === "manager"
        ? ["Edit historical source records", "Import or reset datasets", "Change user roles or reporting-manager assignments"]
        : ["Edit historical source records", "Edit official weekly metrics directly", "Approve reports or AI proposals", "Manage users, budgets or targets"];
      return { role: c.role, permissions, restricted, note: c.role === "member" ? "Weekly reports remain pending and do not affect official forecasts until approved by the assigned manager." : c.role === "manager" ? "Historical source-data corrections are admin-only." : "Historical edits must retain before/after values, editor, timestamp and reason." };
    },
  },
  get_funnel: {
    provenance: "Source",
    spec: { name: "get_funnel", description: "2025 funnel: reach, identified, registered, confirmed, attended, step conversions, show-up (confirmed people who attended ÷ confirmed), biggest leak, engagement-vs-show-up, spend timing. Optional campaign filter and as-of date.",
      parameters: { type: "object", properties: { campaign_id: str("e.g. C02; omit for all"), up_to_date: str("YYYY-MM-DD, end of that IST day; omit for everything") } } },
    run: (a, c) => c.rpc("get_funnel", { p_campaign: a["campaign_id"] ?? null, p_to: a["up_to_date"] ?? null }),
  },
  get_summary_as_of: {
    provenance: "Source",
    spec: { name: "get_summary_as_of", description: "Headline 2025 counts plus show_up_pct and cost_per_attendee (reach, spend, identified, registered, confirmed, attended, day1, day2, walk-ins) as of a date, optionally for one campaign. Use for 'as of' and changed-data questions; always re-call, data may have been edited.",
      parameters: { type: "object", properties: { date: str("YYYY-MM-DD; omit for latest"), campaign_id: str("optional campaign id") } } },
    run: (a, c) => c.rpc("get_summary", { p_campaign: a["campaign_id"] ?? null, p_to: a["date"] ?? null }),
  },
  get_campaign_metrics: {
    provenance: "Source",
    spec: { name: "get_campaign_metrics", description: "Per-campaign spend, reach, identified, registered, confirmed, attended, cost per attendee, show-up (of registered and of confirmed), plus the two channel groups: Paid (Paid Social + Creator Partners) and Partner channels (5 non-paid). Pass campaign_id for one.",
      parameters: { type: "object", properties: { campaign_id: str("e.g. C02") } } },
    run: (a, c) => c.rpc("get_campaign_metrics", { p_campaign: a["campaign_id"] ?? null }),
  },
  compare_campaigns: {
    provenance: "Source",
    spec: { name: "compare_campaigns", description: "Side-by-side comparison of two campaigns by id or name.", parameters: { type: "object", properties: { a: str("campaign id or name"), b: str("campaign id or name") }, required: ["a", "b"] } },
    run: (a, c) => c.rpc("compare_campaigns", { p_a: a["a"], p_b: a["b"] }),
  },
  get_engagement_showup: {
    provenance: "Source",
    spec: { name: "get_engagement_showup", description: "Share of registered people who attended, by number of engagement actions before the event (1–2, 3–4, 5+).", parameters: { type: "object", properties: {} } },
    run: (_a, c) => c.rpc("engagement_showup"),
  },
  get_spend_timing: {
    provenance: "Source",
    spec: { name: "get_spend_timing", description: "2025 share of marketing spend that happened before T-30.", parameters: { type: "object", properties: {} } },
    run: (_a, c) => c.rpc("spend_timing"),
  },
  get_registration_pace: {
    provenance: "Source",
    spec: { name: "get_registration_pace", description: "2025 registration pace curve: share of final registrants registered before (event start date − N days) for N in 0..120.", parameters: { type: "object", properties: { days_before: num("optional N to return only that point") } } },
    run: async (a, c) => {
      const rows = (await c.rpc("registration_pace")) as { days_before: number; pct: number; cumulative: number }[];
      return a["days_before"] === undefined ? rows.filter((r) => [0, 3, 7, 14, 21, 30, 45, 60].includes(r.days_before)) : rows.filter((r) => r.days_before === Number(a["days_before"]));
    },
  },
  get_pace_vs_target: {
    provenance: "Simulated",
    spec: { name: "get_pace_vs_target", description: "2027 registration pace vs the 2025 curve scaled to target (base/expected/stretch lines), the Scale/Change/release-reserve rule verdict, and the attendee forecast. Pass a gate code (G1..G5) or an as_of date; defaults to the latest weekly data. 2027 inputs are Simulated.",
      parameters: { type: "object", properties: { gate: str("G1..G5"), as_of: str("YYYY-MM-DD") } } },
    run: (a, c) => c.rpc("get_pace_vs_target", { p_gate: a["gate"] ?? null, p_as_of: a["as_of"] ?? null }),
  },
  get_gate_status: {
    provenance: "Simulated",
    spec: { name: "get_gate_status", description: "Status of gates G1–G5 (met / missed / upcoming / checkpoint) with thresholds and actual %.", parameters: { type: "object", properties: { as_of: str("YYYY-MM-DD") } } },
    run: (a, c) => c.rpc("get_gate_status", { p_as_of: a["as_of"] ?? null }),
  },
  get_budget: {
    provenance: "Assumed",
    spec: { name: "get_budget", description: "2027 budget lines, allocation, reserve, spend to date (Simulated) and 2025 spend by campaign and spend timing.", parameters: { type: "object", properties: {} } },
    run: (_a, c) => c.rpc("get_budget"),
  },
  get_plan_details: {
    provenance: "Assumed",
    spec: { name: "get_plan_details", description: "2027 plan: event, targets, budget lines (bets with expected added attendees), gates and Scale/Change/Stop thresholds.", parameters: { type: "object", properties: {} } },
    run: (_a, c) => c.rpc("get_plan_details"),
  },
  list_tasks: {
    provenance: "Source",
    spec: { name: "list_tasks", description: "Execution tasks with status, assignee, due date, source (manual/ai).", parameters: { type: "object", properties: { status: str("todo|in_progress|blocked|done"), overdue: { type: "boolean", description: "only overdue" } } } },
    run: (a, c) => c.rpc("list_tasks", { p_status: a["status"] ?? null, p_assigned_to: null, p_overdue: a["overdue"] === true }),
  },
  evaluate_bet: {
    provenance: "Assumed",
    spec: { name: "evaluate_bet", description: "Apply the Scale/Change/Stop threshold of a 2027 bet to an observed value. Bets: College contingents (milestones on time %), Hype Engine (72h lift % AND cost per attendee ₹), Commitment Engine (T-7 yes-replies %), Referral squads (projected ₹/attendee), Road to ZENITH pilot (paid passes per online participant %).",
      parameters: { type: "object", properties: { bet: str("bet name"), value: num("primary metric value"), value2: num("second metric, only for Hype Engine (cost per attendee ₹)") }, required: ["bet", "value"] } },
    run: (a, c) => c.rpc("evaluate_bet", { p_bet: a["bet"], p_value: a["value"], p_value2: a["value2"] ?? null }),
  },
  simulate_reallocation: {
    provenance: "Simulated",
    spec: { name: "simulate_reallocation", description: "What-if: move budget (₹) between 2027 lines. Returns expected and optimistic added attendees, before/after budgets, forecast after, and caveats. Never changes data.",
      parameters: { type: "object", properties: { from_line: str("e.g. Scale-up reserve"), to_line: str("e.g. Referral squads"), amount: num("INR"), gate: str("optional gate code for the pace context") }, required: ["from_line", "to_line", "amount"] } },
    run: (a, c) => c.rpc("simulate_reallocation", { p_from: a["from_line"], p_to: a["to_line"], p_amount: a["amount"], p_gate: a["gate"] ?? null }),
  },
  check_data_availability: {
    provenance: "Source",
    spec: { name: "check_data_availability", description: "Check whether a topic exists in the data. Topics that are NOT in the data: college, city, referral_codes, reconfirmation_replies, ticket_prices. Call this before answering anything about them.",
      parameters: { type: "object", properties: { topic: str("college | city | referral_codes | reconfirmation_replies | ticket_prices | other") }, required: ["topic"] } },
    run: async (a) => {
      const k = String(a["topic"] ?? "").toLowerCase().replace(/[\s-]+/g, "_");
      const hit = NOT_IN_DATA[k];
      return hit ? { available: false, topic: k, reason: hit } : { available: "unknown", topic: k, note: "Not on the known-missing list; verify against the tools. Available data: reach, spend, campaigns, people (type, first campaign), engagement events, registrations, status history, check-ins." };
    },
  },
  create_task_draft: {
    provenance: "Assumed",
    spec: { name: "create_task_draft", description: "Draft a task as a PENDING proposal. Nothing is created until an Admin or Manager confirms it in the UI. Use for any 'create/assign a task' request.",
      parameters: { type: "object", properties: { title: str("short imperative title"), description: str("why and what done looks like"), due_date: str("YYYY-MM-DD"), assignee_email: str("optional, e.g. manager@zenith.demo"), plan_item: str("optional budget line/bet name"), priority: str("low|medium|high") }, required: ["title"] } },
    run: async (a, c) => {
      const assignee = a["assignee_email"] ? await c.rpc("resolve_user", { p_email: a["assignee_email"] }) : null;
      const payload = { title: a["title"], description: a["description"] ?? null, due_date: a["due_date"] ?? null, assigned_to: assignee, plan_item: a["plan_item"] ?? null, priority: a["priority"] ?? "medium" };
      const id = await c.rpc("create_proposal", { p_kind: "create_task", p_title: `Create task: ${a["title"]}`, p_payload: payload, p_rationale: a["description"] ?? null, p_conversation: c.conversationId ?? null });
      return { proposal_id: id, kind: "create_task", status: "pending", payload, requires: "admin or manager confirmation", assignee_resolved: !!assignee || !a["assignee_email"] };
    },
  },
  propose_reallocation: {
    provenance: "Simulated",
    spec: { name: "propose_reallocation", description: "Propose moving budget between 2027 lines (plus an optional follow-up task) as a PENDING proposal. Runs the simulation first. Nothing changes until an Admin or Manager confirms.",
      parameters: { type: "object", properties: { from_line: str("e.g. Scale-up reserve"), to_line: str("e.g. Referral squads"), amount: num("INR"), rationale: str("evidence-based reason"), task_title: str("optional follow-up task"), task_due: str("YYYY-MM-DD"), gate: str("optional gate code") }, required: ["from_line", "to_line", "amount", "rationale"] } },
    run: async (a, c) => {
      const sim = (await c.rpc("simulate_reallocation", { p_from: a["from_line"], p_to: a["to_line"], p_amount: a["amount"], p_gate: a["gate"] ?? null })) as Record<string, any>;
      if (sim["error"] || sim["feasible"] === false) return { error: sim["error"] ?? "Not feasible", simulation: sim };
      const payload = { from: sim["from"], to: sim["to"], amount: a["amount"], simulation: { expected_added_attendees: sim["expected_added_attendees"], optimistic_added_attendees: sim["optimistic_added_attendees"], forecast_after: sim["forecast_after"] },
        task: a["task_title"] ? { title: a["task_title"], due_date: a["task_due"] ?? null, description: a["rationale"], priority: "high" } : null };
      const id = await c.rpc("create_proposal", { p_kind: "reallocate_budget", p_title: `Move ₹${a["amount"]} from ${sim["from"]} to ${sim["to"]}`, p_payload: payload, p_rationale: a["rationale"], p_conversation: c.conversationId ?? null });
      return { proposal_id: id, kind: "reallocate_budget", status: "pending", payload, simulation: sim, requires: "admin or manager confirmation" };
    },
  },
};

export const TOOL_SPECS: ToolSpec[] = Object.values(TOOLS).map((t) => t.spec);
