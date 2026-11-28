// Loads the xlsx into a fresh Supabase project and creates the three demo logins.
//   node scripts/seed.mjs "<xlsx>"            -> DRY RUN: parse + validate only, touches nothing
//   node scripts/seed.mjs "<xlsx>" --apply    -> writes to the project in .env.local (refuses if source tables already have rows)
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (never committed). The 2027 plan is seeded by migration 0005.
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { loadWorkbook } from "./lib/load-xlsx.mjs";

const path = process.argv[2];
const apply = process.argv.includes("--apply");
if (!path) { console.error('Usage: node scripts/seed.mjs "<xlsx>" [--apply]'); process.exit(1); }

const { rows, problems } = loadWorkbook(path);
if (problems.length) { console.error("Workbook problems:\n" + problems.join("\n")); process.exit(1); }
const total = Object.values(rows).reduce((a, r) => a + r.length, 0);
console.log("Parsed workbook:");
for (const [t, r] of Object.entries(rows)) console.log(`  ${t.padEnd(26)} ${String(r.length).padStart(6)} rows`);
console.log(`  total ${total} rows. Sample timestamp: ${rows.src_event[0].event_starts_at} (naive IST)`);
if (!apply) { console.log("\nDry run only. Re-run with --apply to write to the project in .env.local."); process.exit(0); }

function env() {
  const out = { ...process.env };
  if (existsSync(".env.local")) for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in out)) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const E = env();
const url = E.SUPABASE_URL, key = E.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

for (const t of Object.keys(rows)) {
  const { count, error } = await sb.from(t).select("id", { count: "exact", head: true });
  if (error) { console.error(`Cannot read ${t}: ${error.message}. Have the migrations been applied?`); process.exit(1); }
  if (count > 0) { console.error(`${t} already has ${count} rows. Refusing to overwrite; reset from the Data page (admin) first.`); process.exit(1); }
}
const BATCH = 500;
for (const [t, data] of Object.entries(rows)) {
  for (let i = 0; i < data.length; i += BATCH) {
    const chunk = data.slice(i, i + BATCH).map((d, j) => ({ row_num: i + j + 1, data: d }));
    const { error } = await sb.from(t).insert(chunk);
    if (error) { console.error(`Insert into ${t} failed at row ${i}: ${error.message}`); process.exit(1); }
  }
  console.log(`loaded ${t} (${data.length})`);
}
await sb.from("datasets").update({ imported_at: new Date().toISOString() }).eq("id", "2025");

const demo = [["admin", "admin@zenith.demo"], ["manager", "manager@zenith.demo"], ["member", "member@zenith.demo"]];
const { data: list } = await sb.auth.admin.listUsers({ perPage: 200 });
for (const [role, email] of demo) {
  let u = list?.users.find((x) => x.email === email);
  if (!u) { const r = await sb.auth.admin.createUser({ email, password: "Demo@1234", email_confirm: true }); if (r.error) { console.error(email, r.error.message); continue; } u = r.data.user; }
  await sb.from("user_roles").delete().eq("user_id", u.id);
  await sb.from("user_roles").insert({ user_id: u.id, role });
  console.log(`demo user ${email} -> ${role}`);
}
const { data: plan } = await sb.from("plan_event").select("name").limit(1);
console.log(plan?.length ? `2027 plan present: ${plan[0].name}` : "WARNING: plan_event empty. Apply migration 0005.");
console.log("Done. Verify with: npm run eval -- (after the copilot is deployed) or open the Data page checks.");
