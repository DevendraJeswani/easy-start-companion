// In-memory Postgres (PGlite) with every migration applied and the xlsx loaded, plus an rpc() that runs as a given user.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
// Optional dev tool, not a project dependency (Vercel/bun age rule): npm i --no-save @electric-sql/pglite
const { PGlite } = await import("@electric-sql/pglite");
import { loadWorkbook } from "./load-xlsx.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SET_RETURNING = new Set(["registration_pace", "metrics_daily"]);

export async function createLocalDb(xlsxPath) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  const dir = join(here, "..", "..", "supabase", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
  await db.exec("grant select, insert, update, delete on all tables in schema public to authenticated, service_role; grant execute on all functions in schema public to authenticated, service_role;");
  const { rows, problems } = loadWorkbook(xlsxPath);
  if (problems.length) throw new Error(problems.join("; "));
  await db.query("select set_config('zenith.bulk','on', false)");
  for (const [table, data] of Object.entries(rows))
    await db.query(`insert into public.${table}(row_num, data) select ord::int, value from jsonb_array_elements($1::jsonb) with ordinality as x(value, ord)`, [JSON.stringify(data)]);
  const users = {};
  for (const role of ["admin", "manager", "member"]) {
    const id = (await db.query("insert into auth.users(email) values ($1) returning id", [`${role}@zenith.demo`])).rows[0].id;
    await db.query("delete from public.user_roles where user_id=$1", [id]);
    await db.query("insert into public.user_roles(user_id, role) values ($1,$2)", [id, role]);
    users[role] = id;
  }
  return { db, rows, users };
}

/** rpc(fn, args) as the given user (RLS applies). Args are passed by name; objects as JSON. */
const WRITES = /^(create_|approve_|reject_|admin_|import_|reset_|log_)/;
/** `cache` (a Map) memoises read-only calls: pglite is far slower than Postgres, and many questions reuse the same tool calls. Clear it when data changes. */
export function makeRpc(db, userId, cache) {
  return async (fn, args = {}) => {
    const ck = cache && !WRITES.test(fn) ? `${fn}:${JSON.stringify(args)}` : null;
    if (ck && cache.has(ck)) return cache.get(ck);
    const out = await run(fn, args);
    if (ck) cache.set(ck, out);
    else if (cache) cache.clear(); // a write may change what reads return
    return out;
  };
  async function run(fn, args) {
    const keys = Object.keys(args);
    const vals = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
    const call = `public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
    const sql = SET_RETURNING.has(fn) ? `select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) as r from ${call} x` : `select ${call} as r`;
    await db.exec(`set role authenticated; select set_config('test.uid','${userId}', false)`);
    try { return (await db.query(sql, vals)).rows[0].r; }
    catch (e) { throw new Error(`${fn}: ${e.message}`); }
    finally { await db.exec("reset role"); }
  }
}
