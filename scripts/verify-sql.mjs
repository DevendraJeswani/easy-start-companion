// Applies every migration to an in-memory Postgres (PGlite), loads the xlsx, and compares the SQL metric layer with the
// independent computation in scripts/lib/truth.mjs. Needs no database or credentials.
//   node scripts/verify-sql.mjs "<path to Attendee Dataset.xlsx>"
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
// Optional dev tool, not a project dependency (Vercel/bun age rule): npm i --no-save @electric-sql/pglite
const { PGlite } = await import("@electric-sql/pglite");
import { loadWorkbook } from "./lib/load-xlsx.mjs";
import { computeTruth } from "./lib/truth.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const xlsx = process.argv[2];
if (!xlsx) { console.error("Usage: node scripts/verify-sql.mjs <xlsx>"); process.exit(1); }

const db = new PGlite();
// Minimal stand-ins for what Supabase provides.
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);
const dir = join(here, "..", "supabase", "migrations");
for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
  try { await db.exec(readFileSync(join(dir, f), "utf8")); console.log("applied", f); }
  catch (e) { console.error("FAILED", f, "\n", e.message); process.exit(1); }
}
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated, service_role; grant execute on all functions in schema public to authenticated, service_role;`);

// ---- load xlsx (bulk flag keeps change_log clean) ----
const { rows, problems } = loadWorkbook(xlsx);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
await db.query("select set_config('zenith.bulk','on', false)");
for (const [table, data] of Object.entries(rows)) {
  await db.query(`insert into public.${table}(row_num, data) select ord::int, value from jsonb_array_elements($1::jsonb) with ordinality as x(value, ord)`, [JSON.stringify(data)]);
}
const T = computeTruth(rows);
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => Object.values((await q(sql, params))[0])[0];

let pass = 0, fail = 0;
const eq = (label, got, want, tol = 0) => {
  const ok = typeof want === "number" ? Math.abs(Number(got) - want) <= tol : JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}: sql=${JSON.stringify(got)} expected=${JSON.stringify(want)}`);
};

const S = await one("select public.metrics_summary()");
for (const k of ["reach", "spend", "identified", "registered", "confirmed", "confirmed_external", "confirmed_attended", "attended", "day1", "day2", "both_days", "walk_ins"])
  eq(`summary.${k}`, S[k], T.summary[k]);
eq("summary.budget (latest target)", S.budget, 300000);

const pace = await q("select * from public.registration_pace()");
for (const n of [30, 14, 7]) eq(`pace T-${n}`, Number(pace.find((r) => r.days_before === n).pct), T.pace[n], 0.05);

const F = await one("select public.get_funnel()");
eq("funnel.show_up_pct", F.show_up_pct, T.summary.show_up_pct, 0.05);
eq("funnel.biggest_leak", F.biggest_leak.step, "confirmed → attended");
for (const b of F.engagement.buckets) eq(`engagement ${b.bucket}`, b.show_up_pct, T.engagement[b.bucket].show_up_pct, 0.05);
eq("spend before T-30 %", F.spend_timing.before_t30_pct, T.spend_before_t30_pct, 0.05);

const C = await one("select public.get_campaign_metrics()");
for (const c of T.campaigns) {
  const g = C.campaigns.find((x) => x.campaign_id === c.campaign_id);
  for (const k of ["spend", "registered", "confirmed", "attended", "cost_per_attendee"]) eq(`${c.campaign_id} ${k}`, g[k], c[k]);
  eq(`${c.campaign_id} show_up_registered_pct`, g.show_up_registered_pct, c.show_up_registered_pct, 0.05);
  eq(`${c.campaign_id} show_up_confirmed_pct`, g.show_up_confirmed_pct, c.show_up_confirmed_pct, 0.05);
}
const paid = C.groups.find((g) => g.group.startsWith("Paid")), partner = C.groups.find((g) => g.group.startsWith("Partner"));
eq("paid cost/attendee", paid.cost_per_attendee, T.groups.paid.cost_per_attendee);
eq("paid show-up (registered)", paid.show_up_registered_pct, T.groups.paid.show_up_registered_pct, 0.05);
eq("partner cost/attendee", partner.cost_per_attendee, T.groups.partner.cost_per_attendee);

const P = await one("select public.get_pace_vs_target('G2')");
eq("2027 G2 actual %", P.actual_pct_of_expected_goal, T.pace2027.actual_pct, 0.05);
eq("2027 G2 forecast", P.forecast_attendees, T.pace2027.forecast, 1);
eq("2027 G2 verdict", P.rule_verdict, T.pace2027.verdict);
const G = await one("select public.get_gate_status()");
eq("G2 status", G.gates.find((g) => g.code === "G2").status, "missed");
const B = await one("select public.get_budget()");
eq("2027 allocated = budget", B.allocated, B.budget_2027);
const PS = await one("select public.plan_summary()");
eq("plan bets", PS.bets, 6);
const SIM = await one("select public.simulate_reallocation('Scale-up reserve','Referral squads',10000,'G2')");
eq("sim expected added (10000 / (35000/200))", SIM.expected_added_attendees, 57);
for (const [bet, v, v2, want] of [["Commitment Engine", 84, null, "scale"], ["Commitment Engine", 79, null, "change"], ["Commitment Engine", 70, null, "stop"],
  ["Referral squads", 90, null, "scale"], ["Referral squads", 160, null, "stop"], ["Hype Engine", 30, 120, "scale"], ["Hype Engine", 8, 250, "stop"], ["Road to ZENITH pilot", 15, null, "change"]])
  eq(`evaluate_bet ${bet} ${v}${v2 ? "/" + v2 : ""}`, (await one("select public.evaluate_bet($1,$2,$3)", [bet, v, v2])).verdict, want);

// ---- roles / RLS / proposal workflow ----
const uid = async (email, role) => { const id = await one("insert into auth.users(email) values ($1) returning id", [email]); await db.query("delete from public.user_roles where user_id=$1", [id]); await db.query("insert into public.user_roles(user_id, role) values ($1,$2)", [id, role]); return id; };
const admin = await uid("admin@zenith.demo", "admin"), mgr = await uid("manager@zenith.demo", "manager"), mem = await uid("member@zenith.demo", "member");
const accessRequestId = await one("insert into public.admin_access_requests(email) values ('requester@example.com') returning id");

const as = async (id, sql, params) => {
  await db.exec(`set role authenticated; select set_config('test.uid','${id}', false)`);
  try { return { rows: (await db.query(sql, params)).rows }; } catch (e) { return { error: e.message }; } finally { await db.exec("reset role"); }
};
const task = await one("insert into public.tasks(title, assigned_to) values ('Member task', $1) returning id", [mem]);
const other = await one("insert into public.tasks(title, assigned_to) values ('Someone else', $1) returning id", [mgr]);
eq("member reads tasks", (await as(mem, "select count(*)::int c from public.tasks")).rows[0].c, 2);
eq("member updates own task status", (await as(mem, "update public.tasks set status='in_progress' where id=$1 returning status", [task])).rows?.[0]?.status, "in_progress");
eq("member cannot edit own task title", !!(await as(mem, "update public.tasks set title='x' where id=$1", [task])).error, true);
eq("member cannot update others' task", (await as(mem, "update public.tasks set status='done' where id=$1 returning id", [other])).rows?.length, 0);
eq("member cannot insert task", !!(await as(mem, "insert into public.tasks(title) values ('nope')")).error, true);
eq("member cannot import data", !!(await as(mem, "select public.import_rows('src_event','[]'::jsonb,0)")).error, true);
eq("manager cannot import data", !!(await as(mgr, "select public.import_rows('src_event','[]'::jsonb,0)")).error, true);
eq("admin import_rows works", (await as(admin, "select public.import_rows('src_readme','[{\"topic\":\"t\",\"description\":\"d\"}]'::jsonb, 100)")).rows?.[0]?.import_rows, 1);
eq("member cannot read change_log", (await as(mem, "select count(*)::int c from public.change_log")).rows[0].c, 0);
eq("member cannot read Admin access requests", (await as(mem, "select count(*)::int c from public.admin_access_requests")).rows[0].c, 0);
eq("manager cannot read Admin access requests", (await as(mgr, "select count(*)::int c from public.admin_access_requests")).rows[0].c, 0);
eq("admin can read Admin access requests", (await as(admin, "select count(*)::int c from public.admin_access_requests")).rows[0].c, 1);
eq("member cannot approve Admin access request", (await as(mem, "update public.admin_access_requests set status='approved' where id=$1 returning id", [accessRequestId])).rows?.length, 0);
eq("admin can approve Admin access request", (await as(admin, "update public.admin_access_requests set status='approved', reviewed_by=$1, reviewed_at=now() where id=$2 returning status", [admin, accessRequestId])).rows?.[0]?.status, "approved");

// demo workflow: copilot proposes -> manager approves -> budget moved, task created, logged
const pid = (await as(mem, "select public.create_proposal('reallocate_budget','Move ₹10K reserve to referral squads', $1::jsonb, 'G2 pace 44% vs 51%')",
  [JSON.stringify({ from: "Scale-up reserve", to: "Referral squads", amount: 10000, task: { title: "Run extra referral squad push", due_date: "2027-02-19" } })])).rows[0].create_proposal;
eq("member cannot approve", !!(await as(mem, "select public.approve_proposal($1)", [pid])).error, true);
const ap = await as(mgr, "select public.approve_proposal($1)", [pid]);
eq("manager approves", !!ap.rows?.[0]?.approve_proposal?.task_id, true);
eq("reserve now 4000", Number(await one("select budget from public.plan_items where name='Scale-up reserve'")), 4000);
eq("referral now 45000", Number(await one("select budget from public.plan_items where name='Referral squads'")), 45000);
eq("AI task exists", await one("select count(*)::int from public.tasks where source='ai' and proposal_id=$1", [pid]), 1);
eq("activity logged", (await one("select count(*)::int from public.activity_log where action in ('proposal_created','budget_reallocated','task_created','proposal_approved')")) >= 4, true);
eq("approved twice fails", !!(await as(mgr, "select public.approve_proposal($1)", [pid])).error, true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
