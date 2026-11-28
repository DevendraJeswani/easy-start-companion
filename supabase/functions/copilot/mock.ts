// Offline stand-in for an LLM. A deterministic planner picks tools from the question and a composer writes the answer
// ONLY from tool results, returning the same JSON contract a real model must. It exists to test the pipeline (tools, SQL,
// contract, RLS, proposals, evals) with no API key. It is not a substitute for judging a real model's language quality.
import type { GenerateInput, GenerateOutput, Msg, ToolCall } from "./llm.ts";

const inr = (n: any) => "₹" + Number(n).toLocaleString("en-IN");
const num = (n: any) => Number(n).toLocaleString("en-IN");
const CAMPS: [RegExp, string, string][] = [
  [/ambassador/i, "C01", "Campus Ambassadors"], [/paid social/i, "C02", "Paid Social"], [/creator/i, "C03", "Creator Partners"],
  [/college partner/i, "C04", "College Partnerships"], [/referral/i, "C05", "Student Referrals"], [/organic/i, "C06", "Organic Search"], [/community/i, "C07", "Community Groups"],
];
const LINES: [RegExp, string][] = [[/reserve/i, "Scale-up reserve"], [/referral/i, "Referral squads"], [/hype/i, "Hype Engine"], [/commitment/i, "Commitment Engine"],
  [/contingent/i, "College contingents"], [/road/i, "Road to ZENITH pilot"], [/retarget|paid social/i, "Kept 2025 channels"], [/outreach/i, "Outreach tools"]];

function amountIn(t: string): number | undefined {
  const m = t.match(/₹\s?([\d,]+(?:\.\d+)?)\s?(k|l|lakh)?|(?:rs\.?|inr)\s?([\d,]+)\s?(k)?|\b([\d,]+)\s?(k)\b/i);
  if (!m) return undefined;
  const raw = (m[1] ?? m[3] ?? m[5] ?? "").replace(/,/g, ""); let v = Number(raw);
  const unit = (m[2] ?? m[4] ?? m[6] ?? "").toLowerCase();
  if (unit === "k") v *= 1000; if (unit === "l" || unit === "lakh") v *= 100000;
  return v;
}
function dateIn(t: string): string | undefined {
  const iso = t.match(/\b(20\d\d-\d\d-\d\d)\b/); if (iso) return iso[1];
  const months: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04" };
  const m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr)[a-z]*/i) ?? t.match(/\b(jan|feb|mar|apr)[a-z]*\s+(\d{1,2})\b/i);
  if (!m) return undefined;
  const [d, mo] = /\d/.test(m[1]!) ? [m[1]!, m[2]!] : [m[2]!, m[1]!];
  return `2025-${months[mo.toLowerCase().slice(0, 3)]}-${d.padStart(2, "0")}`;
}

type Plan = { calls: [string, Record<string, unknown>][]; isDefault?: boolean };

function plan(raw: string): Plan {
  const t = raw.toLowerCase();
  if (/\bcollege|\bcity\b|\bcities\b|referral code|reconfirm|ticket price|ticket revenue|\brevenue|price of|\bnps\b|satisfaction|feedback|survey|gender|salary|income|kolkata/.test(t)) {
    const topic = /college/.test(t) ? "college" : /\bcity|cities|kolkata/.test(t) ? "city" : /referral code/.test(t) ? "referral_codes" : /reconfirm/.test(t) ? "reconfirmation_replies" : /ticket|revenue|price/.test(t) ? "ticket_prices" : "other";
    return { calls: [["check_data_availability", { topic }]] };
  }
  const gate = t.match(/\bg([1-5])\b/)?.[1];
  const behind = /behind|below|lagging|short|at risk|gap|44/.test(t);
  if (/(what should|what do we do|recommend|suggest|fix|catch up|close the gap)/.test(t) && (gate || behind || /pace|forecast/.test(t)))
    return { calls: [["get_pace_vs_target", { gate: gate ? "G" + gate : "G2" }], ["get_campaign_metrics", {}], ["simulate_reallocation", { from_line: "Scale-up reserve", to_line: "Referral squads", amount: 10000, gate: gate ? "G" + gate : "G2" }],
      ["propose_reallocation", { from_line: "Scale-up reserve", to_line: "Referral squads", amount: 10000, gate: gate ? "G" + gate : "G2", rationale: "Registrations are behind the 2025 curve scaled to target; Student Referrals was one of the cheapest 2025 sources per attendee, so move reserve there.", task_title: "Launch extra referral squad push", task_due: "2027-02-19" }]] };
  if (/(create|add|make|assign|draft).*task|\btask\b.*(for|to)\b.*(create|add)/.test(t)) {
    const title = raw.replace(/^.*?task( to| for| called| named|:)?\s*/i, "").replace(/\s+by\s+20\d\d-\d\d-\d\d.*/i, "").trim() || "Follow-up from copilot";
    return { calls: [["create_task_draft", { title: title.charAt(0).toUpperCase() + title.slice(1), due_date: dateIn(raw)?.replace("2025", "2027"), description: "Created from a copilot suggestion; pending confirmation." }]] };
  }
  if (/\b(move|shift|reallocate|transfer)\b|what if.*(move|shift)|simulate/.test(t) && amountIn(raw)) {
    const found = LINES.map(([re, n]) => ({ n, i: t.search(re) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i).map((x) => x.n);
    const from = /from (the )?reserve|reserve to|reserve into/.test(t) ? "Scale-up reserve" : found[0] ?? "Scale-up reserve";
    const to = found.find((n) => n !== from) ?? "Referral squads";
    const sim = /simulate|what if|what happens|would|how many|expect|extra|impact|effect|gain/.test(t);
    return { calls: [sim ? ["simulate_reallocation", { from_line: from, to_line: to, amount: amountIn(raw), gate: "G2" }] : ["propose_reallocation", { from_line: from, to_line: to, amount: amountIn(raw), gate: "G2", rationale: "Requested by the user; see simulation.", task_title: "Execute the approved budget move" }]] };
  }
  const bet = /(commitment|hype|referral squad|contingent|road to)/.exec(t);
  if (bet && /(scale|stop|change|threshold|verdict|decision)/.test(t)) {
    const nums = [...t.matchAll(/(\d+(?:\.\d+)?)\s?(%|₹|rs)?/g)].map((m) => Number(m[1]));
    const name = { commitment: "Commitment Engine", hype: "Hype Engine", "referral squad": "Referral squads", contingent: "College contingents", "road to": "Road to ZENITH pilot" }[bet[1]!]!;
    return { calls: [["evaluate_bet", { bet: name, value: nums[0] ?? 0, ...(name === "Hype Engine" && nums[1] !== undefined ? { value2: nums[1] } : {}) }]] };
  }
  if (/\btasks?\b|overdue|to-?do/.test(t)) return { calls: [["list_tasks", /overdue/.test(t) ? { overdue: true } : {}]] };
  if (/gate/.test(t) && !/pace|forecast/.test(t)) return { calls: [["get_gate_status", {}]] };
  if (/(pace|forecast|on track|projected|run.?rate|2027 target|stretch|base target)/.test(t) || (gate && !/budget/.test(t)))
    return { calls: [["get_pace_vs_target", gate ? { gate: "G" + gate } : {}], ["get_gate_status", {}]] };
  if (/(2027|reserve|allocat|unallocated|plan)/.test(t) && /(budget|reserve|allocat|bets?|plan)/.test(t)) return { calls: [["get_budget", {}], ["get_plan_details", {}]] };
  const named = CAMPS.filter(([re]) => re.test(t));
  if (/(compare|versus|\bvs\.?\b)/.test(t) && named.length >= 2) return { calls: [["compare_campaigns", { a: named[0]![1], b: named[1]![1] }]] };
  if (/(engagement|actions? before|engaged)/.test(t)) return { calls: [["get_engagement_showup", {}]] };
  if (/(before t-?30|early spend|front.?load|spend timing|spent early)/.test(t)) return { calls: [["get_spend_timing", {}]] };
  const asOf = dateIn(raw);
  if (/\bas of\b|\bby\b|\bbefore\b|\bupto\b|\bup to\b/.test(t) && asOf) return { calls: [["get_summary_as_of", { date: asOf }]] };
  if (/(total|overall) (marketing )?spend|how much (did we|was) (spend|spent)|marketing spend/.test(t) && !named.length && !/(paid|partner|campaign|channel)/.test(t)) return { calls: [["get_funnel", {}]] };
  if (/(cost per|cpa|campaign|channel|paid|partner|cheapest|expensive|best|worst|roi|efficien|₹\/attendee|per attendee)/.test(t) || named.length)
    return { calls: [["get_campaign_metrics", named.length === 1 && !/(paid|partner)/.test(t) ? { campaign_id: named[0]![1] } : {}]] };
  if (/(registration pace|how fast|t-?\d+)/.test(t)) return { calls: [["get_registration_pace", {}]] };
  if (/(funnel|show.?up|drop|leak|conversion|convert|attend|regist|confirm|reach|identified|walk|day 1|day 2|both days|no.?show|spend)/.test(t)) return { calls: [["get_funnel", {}]] };
  return { calls: [["get_funnel", {}]], isDefault: true };
}

const isFollowUp = (t: string) => t.trim().split(/\s+/).length <= 9 && /^(and|what about|how about|why|so|then|ok|also|which|what is that|that|those|it)\b/i.test(t.trim());

function composeFrom(results: { name: string; result: any }[], question: string): { reply: string; assumptions: string[]; missing: string[]; cites: string[] } {
  const parts: string[] = [], assumptions: string[] = [], missing: string[] = [], cites: string[] = [];
  const q = question.toLowerCase();
  for (const { name, result: w } of results) {
    const r = w?.result ?? {}; const id = w?.evidence_id as string; if (id) cites.push(id);
    if (r?.error) { parts.push(`I could not compute that: ${r.error}.`); if (r.missing_data) missing.push(...r.missing_data); continue; }
    if (name === "check_data_availability") {
      if (r.available === false) { parts.push(`The data cannot answer this. ${r.reason} I will not guess; this would need to be collected.`); missing.push(r.reason); }
      else { parts.push("The data cannot answer this: it is not in the dataset (people, campaigns, spend, engagement, registrations, status history, check-ins). I will not guess."); missing.push(`No field in the dataset covers "${r.topic}"`); }
    } else if (name === "get_funnel") {
      const s = r.summary;
      parts.push(`2025 funnel (Source): reach ${num(s.reach)} (platform-reported, not unique people) → identified ${num(s.identified)} → registered ${num(s.registered)} → confirmed ${num(s.confirmed)} → attended ${num(s.attended)} unique admitted.`);
      parts.push(`Show-up = confirmed people who attended ÷ confirmed = ${num(s.confirmed_attended)} ÷ ${num(s.confirmed)} = ${r.show_up_pct}%. Total attended ${num(s.attended)} also includes ${num(s.walk_ins)} walk-ins and unconfirmed people.`);
      parts.push(`Day 1 ${num(s.day1)}, Day 2 ${num(s.day2)}; ${num(s.both_days)} (${r.both_days_pct}%) came both days. Biggest person-level leak: ${r.biggest_leak.step} (${r.biggest_leak.drop_pct}% drop).`);
      if (/engag/.test(q)) for (const b of r.engagement.buckets) parts.push(`${b.bucket}: ${b.show_up_pct}% of registered attended.`);
      parts.push(`Marketing spend ${inr(s.spend)}; cost per attendee ${inr(r.cost_per_attendee)} (spend ÷ unique attendees).`);
      parts.push(`${r.spend_timing.before_t30_pct}% of spend happened before T-30.`);
      assumptions.push("Show-up uses confirmed people who attended ÷ confirmed (confirmed counts all person types).");
    } else if (name === "get_summary_as_of") {
      parts.push(`Counts (Source, as of the requested date): reach ${num(r.reach)}, spend ${inr(r.spend)}, identified ${num(r.identified)}, registered ${num(r.registered)}, confirmed ${num(r.confirmed)}, attended ${num(r.attended)}.`);
      assumptions.push("Counts are cumulative to the end of the chosen IST day; confirmed uses the latest status before that day.");
    } else if (name === "get_campaign_metrics") {
      for (const g of r.groups ?? []) parts.push(`${g.group}: ${inr(g.spend)} spend, ${num(g.attended)} attended, ${inr(g.cost_per_attendee)} per attendee, show-up ${g.show_up_registered_pct}% of registered (${g.show_up_confirmed_pct}% of confirmed).`);
      for (const c of r.campaigns) parts.push(`${c.name} (${c.channel}): ${inr(c.cost_per_attendee)} per attendee, ${num(c.attended)} attended on ${inr(c.spend)}, show-up ${c.show_up_registered_pct}% of registered / ${c.show_up_confirmed_pct}% of confirmed.`);
      assumptions.push("Groups: Paid = Paid Social + Creator Partners; Partner channels = the 5 non-paid campaigns. Cost per attendee = spend ÷ unique attributed attendees.");
    } else if (name === "compare_campaigns") {
      const a = r.a, b = r.b;
      parts.push(`${a.name}: ${inr(a.cost_per_attendee)} per attendee, show-up ${a.show_up_registered_pct}% of registered. ${b.name}: ${inr(b.cost_per_attendee)} per attendee, show-up ${b.show_up_registered_pct}%. Cost ratio ${r.cost_per_attendee_ratio}×, show-up gap ${r.show_up_registered_gap_pts} points.`);
    } else if (name === "get_engagement_showup") {
      for (const b of r.buckets) parts.push(`${b.bucket}: ${num(b.attended)} of ${num(b.registered)} registered attended (${b.show_up_pct}%).`);
      assumptions.push(r.basis);
    } else if (name === "get_spend_timing") parts.push(`${r.before_t30_pct}% of 2025 spend (${inr(r.before_t30_spend)} of ${inr(r.total_spend)}) was before T-30.`);
    else if (name === "get_registration_pace") parts.push(`2025 pace (registered before event start − N days): ` + r.map((p: any) => `T-${p.days_before}: ${p.pct}%`).join(", ") + ".");
    else if (name === "get_pace_vs_target") {
      parts.push(`2027 pace (Simulated inputs): ${r.registrations_cum != null ? num(r.registrations_cum) : "n/a"} registrations = ${r.actual_pct_of_expected_goal}% of the expected-target registration goal vs the ${r.curve_pct}% curve (gap ${r.gap_pts} pts). Position: ${r.position}; rule verdict: ${r.rule_verdict}.`);
      parts.push(`Forecast ${num(r.forecast_attendees)} attendees (run-rate ${num(r.run_rate_forecast)}), vs base ${num(r.targets.base)}, expected ${num(r.targets.expected)}, stretch ${num(r.targets.stretch)}.`);
      assumptions.push(...(r.assumptions ?? []));
    } else if (name === "get_gate_status") parts.push("Gates: " + r.gates.map((g: any) => `${g.code} ${g.status}${g.actual_pct != null ? ` (${g.actual_pct}% vs ${g.threshold_pct ?? "n/a"}%)` : ""}`).join("; ") + ".");
    else if (name === "get_budget") { parts.push(`2027 budget (Assumed) ${inr(r.budget_2027)}, allocated ${inr(r.allocated)}, reserve ${inr(r.reserve)}; spend to date (Simulated) ${r.spent_to_date_2027 != null ? inr(r.spent_to_date_2027) : "n/a"}. 2025 spend ${inr(r.spend_2025.total_spend)}.`); }
    else if (name === "get_plan_details") parts.push("Plan lines: " + r.items.map((i: any) => `${i.name} ${inr(i.budget)}${i.expected_added ? ` (${i.expected_added > 0 ? "+" : ""}${i.expected_added} attendees)` : ""}`).join("; ") + ".");
    else if (name === "list_tasks") parts.push(r.length ? `${r.length} task(s): ` + r.map((t: any) => `${t.title} [${t.status}${t.due_date ? ", due " + t.due_date : ""}]`).join("; ") : "No tasks match.");
    else if (name === "evaluate_bet") parts.push(`${r.bet}: ${r.metric} = ${r.value}${r.value2 != null ? ` and ${r.metric2} = ${r.value2}` : ""} → ${String(r.verdict).toUpperCase()}. ${r.action}.`);
    else if (name === "simulate_reallocation") {
      parts.push(`Simulation (Simulated): moving ${inr(r.amount)} from ${r.from} to ${r.to} adds about ${r.expected_added_attendees} attendees at the planned ${inr(r.planned_cost_per_added_attendee)} per added attendee (optimistic ${r.optimistic_added_attendees} at the 2025 channel rate of ${inr(r.observed_2025_cost_per_attendee)}).`);
      if (r.forecast_before != null) parts.push(`Forecast ${num(r.forecast_before)} → ${num(r.forecast_after)}.`);
      for (const n of r.notes ?? []) parts.push(String(n)); assumptions.push(...(r.assumptions ?? []));
    } else if (name === "create_task_draft" || name === "propose_reallocation") {
      if (name === "propose_reallocation" && r.payload?.simulation) parts.push(`Simulated effect: about ${r.payload.simulation.expected_added_attendees} added attendees (optimistic ${r.payload.simulation.optimistic_added_attendees}).`);
      parts.push(`I drafted "${r.payload?.title ?? "a budget move"}" as a pending proposal. Nothing is created or moved until an Admin or Manager confirms it in the app.`);
    }
  }
  return { reply: parts.join(" "), assumptions: [...new Set(assumptions)], missing: [...new Set(missing)], cites: [...new Set(cites)] };
}

export function mockGenerate(i: GenerateInput): GenerateOutput {
  const msgs: Msg[] = i.messages;
  const last = msgs[msgs.length - 1]!;
  if (last.role === "user" && /ONLY the JSON object/.test(last.text ?? "")) return { text: JSON.stringify({ reply: "Done.", citations: [], assumptions: [], missing_data: [] }) };
  if (last.role === "user") {
    const userTexts = msgs.filter((m) => m.role === "user" && m.text).map((m) => m.text!);
    const text = last.text ?? "";
    let p = plan(text);
    if ((p.isDefault || isFollowUp(text)) && userTexts.length > 1) p = plan(userTexts[userTexts.length - 2]! + " " + text);
    // a follow-up that names a campaign narrows the previous campaign question
    const named = CAMPS.filter(([re]) => re.test(text));
    if (named.length === 1 && p.calls[0]?.[0] === "get_campaign_metrics") p = { calls: [["get_campaign_metrics", { campaign_id: named[0]![1] }]] };
    return { toolCalls: p.calls.map(([name, args], n) => ({ id: `m${msgs.length}_${n}`, name, args } as ToolCall)) };
  }
  // tool results are in: compose the answer from them only
  const lastUserIdx = msgs.map((m) => m.role).lastIndexOf("user");
  const question = msgs.slice(0, lastUserIdx + 1).filter((m) => m.role === "user" && m.text).map((m) => m.text).slice(-2).join(" ");
  const results = msgs.slice(lastUserIdx + 1).filter((m) => m.role === "tool").flatMap((m) => (m.toolResults ?? []).map((r) => ({ name: r.name, result: r.result })));
  const c = composeFrom(results, question);
  return { text: JSON.stringify({ reply: c.reply, citations: c.cites.map((e) => ({ evidence_id: e })), assumptions: c.assumptions, missing_data: c.missing }) };
}
