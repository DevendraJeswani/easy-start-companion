// Runs eval/questions.json against the copilot and reports pass/fail.
//   Local, offline (in-memory Postgres + mock model, no keys):   node scripts/eval.mjs --local "<xlsx>"
//   Local DB + a REAL model (tests the model, no deployment):     LLM_PROVIDER=gemini LLM_API_KEY=... node scripts/eval.mjs --local "<xlsx>"
//   Against the deployed edge function (needs .env.local + seeded project + copilot secrets):  node scripts/eval.mjs --remote
// Options: --only=N01,C03   --category=changed   --out=eval/results.json
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { createLLM } from "../supabase/functions/copilot/llm.ts";
import { runCopilot } from "../supabase/functions/copilot/core.ts";

const args = process.argv.slice(2);
const flag = (n) => args.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const local = args.includes("--local"), remote = args.includes("--remote");
if (!local && !remote) { console.error('Use --local "<xlsx>" or --remote'); process.exit(1); }
const only = flag("only")?.split(","), category = flag("category");
const spec = JSON.parse(readFileSync("eval/questions.json", "utf8"));
const questions = spec.questions.filter((q) => (!only || only.includes(q.id)) && (!category || q.category === category));

const norm = (s) => String(s).toLowerCase().replace(/[₹,]/g, "");
function grade(q, res) {
  const e = q.expect, reply = norm(res.reply), fails = [];
  for (const c of e.contains ?? []) if (!reply.includes(norm(c))) fails.push(`missing "${c}"`);
  if (e.contains_any && !e.contains_any.some((c) => reply.includes(norm(c)))) fails.push(`none of [${e.contains_any.join(" | ")}] present`);
  for (const c of e.not_contains ?? []) if (reply.includes(norm(c))) fails.push(`must not say "${c}"`);
  if (e.missing_data && !(res.missing_data?.length > 0)) fails.push("missing_data empty");
  if (e.proposed_action === false && res.proposed_action) fails.push("unexpected proposed_action");
  if (typeof e.proposed_action === "string") {
    if (!res.proposed_action) fails.push("no proposed_action");
    else if (res.proposed_action.kind !== e.proposed_action) fails.push(`proposal kind ${res.proposed_action.kind} != ${e.proposed_action}`);
  }
  if (typeof e.can_confirm === "boolean" && res.proposed_action && res.proposed_action.can_confirm !== e.can_confirm) fails.push(`can_confirm should be ${e.can_confirm}`);
  const tools = (res.citations ?? []).map((c) => c.tool).concat((res.evidence ?? []).map((x) => x.tool));
  for (const t of e.tools_include ?? []) if (!tools.includes(t)) fails.push(`tool ${t} not used`);
  if (e.not_contains_numbers && (res.grounding?.ungrounded_numbers?.length ?? 0) > 0) fails.push(`invented numbers: ${res.grounding.ungrounded_numbers.join(",")}`);
  if (q.strict && (res.grounding?.ungrounded_numbers?.length ?? 0) > 0) fails.push(`ungrounded numbers: ${res.grounding.ungrounded_numbers.join(",")}`);
  if (!res.citations?.length && !(e.missing_data)) fails.push("no citations");
  return fails;
}

// ---------------- backends ----------------
async function localBackend() {
  const xlsx = args[args.indexOf("--local") + 1];
  if (!xlsx || xlsx.startsWith("--")) { console.error('Usage: --local "<xlsx>"'); process.exit(1); }
  const { createLocalDb, makeRpc } = await import("./lib/pg-local.mjs");
  const { db, users } = await createLocalDb(xlsx);
  const cache = new Map();
  const llm = createLLM({ provider: process.env.LLM_PROVIDER ?? "mock", apiKey: process.env.LLM_API_KEY, model: process.env.LLM_MODEL });
  console.log(`Local backend, model: ${llm.name}`);
  return {
    async ask(role, message, history, conversationId) { return runCopilot({ llm, rpc: makeRpc(db, users[role], cache), message, history, role, conversationId }); },
    async applySetup(steps) {
      const undo = [];
      cache.clear();
      for (const s of steps) {
        if (s.kind === "src_update") {
          const rows = (await db.query(`select id, data from public.${s.table} where data->>$1 = $2`, [s.where.field, String(s.where.value)])).rows;
          for (const r of rows) { undo.push(() => db.query(`update public.${s.table} set data = $1::jsonb where id = $2`, [JSON.stringify(r.data), r.id])); await db.query(`update public.${s.table} set data = data || $1::jsonb where id = $2`, [JSON.stringify(s.set), r.id]); }
        } else if (s.kind === "weekly_set") {
          const old = (await db.query("select registrations_cum from public.weekly_metrics where week_ending = $1", [s.week_ending])).rows[0];
          undo.push(() => db.query("update public.weekly_metrics set registrations_cum = $1 where week_ending = $2", [old.registrations_cum, s.week_ending]));
          await db.query("update public.weekly_metrics set registrations_cum = $1 where week_ending = $2", [s.registrations_cum, s.week_ending]);
        }
      }
      return async () => { for (const u of undo.reverse()) await u(); cache.clear(); };
    },
  };
}

async function remoteBackend() {
  const { createClient } = await import("@supabase/supabase-js");
  const env = { ...process.env };
  if (existsSync(".env.local")) for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) { console.error("Missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY in .env.local"); process.exit(1); }
  const sessions = {};
  for (const role of ["admin", "manager", "member"]) {
    const c = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await c.auth.signInWithPassword({ email: `${role}@zenith.demo`, password: "Demo@1234" });
    if (error) { console.error(`Cannot sign in ${role}@zenith.demo: ${error.message}. Run npm run seed first.`); process.exit(1); }
    sessions[role] = { client: c, token: data.session.access_token };
  }
  console.log(`Remote backend ${url}`);
  return {
    async ask(role, message, _history, conversationId) {
      const res = await fetch(`${url}/functions/v1/copilot`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${sessions[role].token}`, apikey: key }, body: JSON.stringify({ message, conversation_id: conversationId }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      return j;
    },
    async applySetup(steps) {
      const admin = sessions.admin.client, undo = [];
      for (const s of steps) {
        if (s.kind === "src_update") {
          const { data } = await admin.from(s.table).select("id,data").eq(`data->>${s.where.field}`, String(s.where.value));
          for (const r of data ?? []) { undo.push(async () => admin.from(s.table).update({ data: r.data }).eq("id", r.id)); await admin.from(s.table).update({ data: { ...r.data, ...s.set } }).eq("id", r.id); }
        } else if (s.kind === "weekly_set") {
          const { data } = await admin.from("weekly_metrics").select("registrations_cum").eq("week_ending", s.week_ending).single();
          undo.push(async () => admin.from("weekly_metrics").update({ registrations_cum: data.registrations_cum }).eq("week_ending", s.week_ending));
          await admin.from("weekly_metrics").update({ registrations_cum: s.registrations_cum }).eq("week_ending", s.week_ending);
        }
      }
      return async () => { for (const u of undo.reverse()) await u(); };
    },
  };
}

// ---------------- run ----------------
const backend = local ? await localBackend() : await remoteBackend();
const results = [];
for (const q of questions) {
  const t0 = Date.now();
  let teardown, res, fails = [], err;
  try {
    if (q.setup) teardown = await backend.applySetup(q.setup);
    const history = []; let conv = null;
    for (const turn of q.turns) {
      res = await backend.ask(q.role ?? "manager", turn, history, conv);
      conv = res.conversation_id ?? conv;
      history.push({ role: "user", text: turn }, { role: "assistant", text: res.reply });
    }
    fails = grade(q, res);
  } catch (e) { err = String(e.message ?? e); fails = [`error: ${err}`]; }
  finally { if (teardown) await teardown(); }
  results.push({ id: q.id, category: q.category, question: q.turns.at(-1), pass: fails.length === 0, fails, ms: Date.now() - t0, reply: res?.reply, citations: res?.citations?.map((c) => c.id + ":" + c.tool), proposed_action: res?.proposed_action?.kind, ungrounded: res?.grounding?.ungrounded_numbers });
  console.log(`${fails.length ? "FAIL" : "PASS"}  ${q.id.padEnd(4)} ${q.category.padEnd(12)} ${q.turns.at(-1).slice(0, 70)}${fails.length ? "\n        -> " + fails.join("; ") : ""}`);
}
const by = {};
for (const r of results) { by[r.category] ??= { pass: 0, total: 0 }; by[r.category].total++; if (r.pass) by[r.category].pass++; }
const pass = results.filter((r) => r.pass).length;
console.log("\nBy category:", Object.entries(by).map(([c, v]) => `${c} ${v.pass}/${v.total}`).join(" · "));
console.log(`TOTAL ${pass}/${results.length} passed`);
writeFileSync(flag("out") ?? `eval/results-${local ? "local" : "remote"}.json`, JSON.stringify({ at: new Date().toISOString(), total: results.length, pass, results }, null, 1));
process.exit(pass === results.length ? 0 : 1);
