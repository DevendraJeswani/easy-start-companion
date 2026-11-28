// Signs in as demo users on the project in .env.local and checks headline numbers + roles.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
const env = {}; for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const login = async (role) => { const c = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } }); const { error } = await c.auth.signInWithPassword({ email: `${role}@zenith.demo`, password: "Demo@1234" }); if (error) throw new Error(role + ": " + error.message); return c; };
const a = await login("admin"), m = await login("manager"), mem = await login("member");
const t0 = Date.now();
const { data: s, error } = await a.rpc("metrics_summary"); if (error) throw error;
console.log("summary", JSON.stringify({ reach: s.reach, spend: s.spend, identified: s.identified, registered: s.registered, confirmed: s.confirmed, confirmed_attended: s.confirmed_attended, attended: s.attended, day1: s.day1, day2: s.day2, both: s.both_days, walk: s.walk_ins }), Date.now() - t0, "ms");
for (const [fn, args] of [["get_funnel", {}], ["get_campaign_metrics", {}], ["get_pace_vs_target", { p_gate: "G2" }], ["get_gate_status", {}], ["get_budget", {}]]) { const t = Date.now(); const r = await a.rpc(fn, args); console.log(fn, r.error ? "ERR " + r.error.message : "ok", Date.now() - t, "ms"); }
const { data: f } = await a.rpc("get_funnel"); console.log("show_up", f.show_up_pct, "leak", JSON.stringify(f.biggest_leak));
const { data: p } = await a.rpc("get_pace_vs_target", { p_gate: "G2" }); console.log("G2", p.actual_pct_of_expected_goal, p.curve_pct, p.forecast_attendees, p.rule_verdict);
console.log("member import denied:", !!(await mem.rpc("import_rows", { p_table: "src_event", p_rows: [], p_offset: 0 })).error);
console.log("manager tasks insert ok:", !(await m.from("tasks").insert({ title: "live-check" })).error);
await a.from("tasks").delete().eq("title", "live-check");
console.log("member tasks insert denied:", !!(await mem.from("tasks").insert({ title: "x" })).error);
