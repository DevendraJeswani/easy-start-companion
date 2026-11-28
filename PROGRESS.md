# PROGRESS

_Read this first when continuing. Updated at the end of autonomous session 1._

## Definitions fixed by the product owner (shown as "basis" in UI + copilot)
1. **Confirmed = 2,540** (latest status before event start, ALL person types; external-only = 2,500). **Show-up = confirmed people who attended ÷ confirmed = 1,925 ÷ 2,540 = 75.8%**. Total attended 2,050 (incl. 125 walk-ins and unconfirmed) is shown separately and never divided by confirmed.
2. **Pace T-N** = share of final registrants who registered *before* (event-start date − N days): T-30 51.4 / T-14 78.2 / T-7 90.0 %.
3. **Engagement vs show-up** base = *registered* people: 1–2 actions 61.3%, 3–4 73.0%, 5+ 69.9%.
4. **Channels**: "Paid (Paid Social + Creator Partners)" ₹295/attendee, 50% show-up of registered (59% of confirmed). "Partner channels (5 non-paid)" ₹87/attendee, campaigns' show-up 75–86% of registered. Each campaign is also shown alone (Paid Social alone ₹274).

## Deck corrections for you
- **Engagement 5+**: the deck's "78% at 5+" is not reproducible on the registered base (69.9%). 78–79% only appears on the *confirmed* base (where the buckets are 70 / 80 / 79). Use 69.9% or restate all buckets on the confirmed base.
- **Show-up 76%** is 1,925 ÷ 2,540 (75.8%). 2,050 ÷ 2,540 = 80.7% is not show-up.
- **Bets vs expected**: the bets sum to +1,150 net (+1,400 gross) on a 2,460 base = 3,610, but the deck's expected is ~2,900 / stretch 3,200. The deck must apply an overlap/haircut not in the data I was given.
- **Forecast ~2,650 at G2**: straight scaling gives 2,900 × 44/51 ≈ 2,502, not 2,650. I added an explicit editable assumption `plan_event.forecast_recovery = 0.37` (share of the shortfall recovered by already-planned levers) which yields 2,649. Replace it with the deck's real method if different.
- **Pace/confirmed notes**: "51/78/90" only reproduces with "registered before (start date − N)"; counting through the end of the day gives 52.5/80.1/92.2.

## Done (all pushed to `main`)
- [x] Build/test/dev server verified (TanStack Start, Lovable Cloud origin).
- [x] `supabase/migrations/` 0001–0006, rebuilt for an EMPTY project: base schema + RLS + import/reset, workflow schema (task assignee, member-status-only trigger, weekly_metrics, ai_proposals, activity_log, conversations, thresholds, approve/reject/create proposal, admin_set_role), metric views + `metrics_summary`/`registration_pace`/`metrics_daily`/`plan_summary`, growth functions (`get_funnel`, `get_campaign_metrics`, `compare_campaigns`, `get_pace_vs_target`, `get_gate_status`, `get_budget`, `list_tasks`, `evaluate_bet`, `simulate_reallocation`, `engagement_showup`, `spend_timing`), 2027 plan seed (+ simulated weekly inputs to G2), copilot helpers.
- [x] `npm run verify:sql -- "<xlsx>"`: all migrations applied to in-memory Postgres (PGlite), xlsx loaded, SQL vs independent JS truth (`scripts/lib/truth.mjs`), RLS and the propose → approve → task workflow. **105/105 pass.**
- [x] `npm run truth -- "<xlsx>"` prints ground-truth metrics.
- [x] `npm run seed -- "<xlsx>" [--apply]`: dry run by default; `--apply` loads 28,063 rows + 3 demo users into the project in `.env.local` (refuses non-empty tables). Browser import uses the same timezone-independent parser.
- [x] Copilot edge function (`supabase/functions/copilot`): provider-swappable (Gemini, Claude, mock), 17 typed tools mapped to SQL, `{reply, citations[], assumptions[], missing_data[], proposed_action?}` contract, grounding check, history for follow-ups, confirm-before-act proposals. Chat UI + Manager confirm flow in `assistant.tsx`.
- [x] Eval set `eval/questions.json` (48 questions, expected values computed from the xlsx) and runner `scripts/eval.mjs` (`--local` offline with mock or a real key, `--remote`). Offline result: see "Eval status".
- [x] Pages wired to the SQL layer through `src/lib/api.ts`: Funnel, Campaigns (+drawer, prioritisation, budget simulator), Tasks (+AI proposals, activity log), Gates & Decisions (+thresholds checker, weekly inputs), Users (role change, create user), Assistant. Overview show-up fixed to the agreed definition.
- [x] README draft (definitions, calculations, framework, copilot, evals, setup, limitations).

## Eval status
- Offline (mock model + in-memory Postgres): first run 43/48; after fixing the mock planner/composer and exposing `cost_per_attendee` in `get_funnel`, the 5 failures re-ran green, so **48/48** (normal 19, calculation 9, follow-up 6, changed-data 4, unanswerable 6, action/role 4). This validates the pipeline (tools, SQL, contract, RLS, proposals, changed-data), not a real model's language quality. The real test needs the LLM key (`npm run eval:local` with `LLM_PROVIDER`/`LLM_API_KEY`, then `npm run eval:remote`).

## Session 2 (live on own Supabase project ekxcadlvewiwfagsnuga)
- Migrations 0001–0009 pushed; xlsx seeded (28,063 rows); demo users + roles verified; live numbers match (`node scripts/live-check.mjs`: 2,540 / 1,925 / 2,050 / 75.8% / G2 44% vs 51%, forecast 2,649, member import denied, member task insert denied).
- Performance: v_attended rewritten, indexes added, `authenticated` statement_timeout 45s (heavy functions take 3–7 s on the hosted DB).
- Committed `.env` now points at the new project (URL + anon key only).
- Copilot deployed (Gemini, `gemini-3.1-flash-lite`; model/fallbacks in `llm.ts`, `gemini-2.5-flash*` is retired for new keys). Needed: thought-signature echo for Gemini 3 tool calls. Live evals (12+ key questions incl. changed-data, unanswerable, follow-up, task/budget proposals): all pass except F02 (omits the registered-base %) and an occasional HTTP 546/5xx flake under load.
- Decisions: 2027 provenance words (Simulated/Assumed) are appended by code if the model omits them; `get_summary` adds show-up and cost-per-attendee so the model never divides.
- Deploy: README "Deploy on Vercel" lists env var names.

## Next
1. Visual QA of every page in a browser as admin/manager/member (only build/type-check and RPC checks done); fix UI bugs.
2. Run the full 48-question eval remotely (`npm run eval:remote`); Gemini free tier is rate-limited, run in batches with `--only=`.
3. Copilot latency (15–45 s): trim tool result sizes / cache heavy RPCs; consider materialised views.
4. Regenerate Supabase types; Users page already built.

## Known issues / risks
- Nothing has been applied to any hosted database. The Lovable Cloud DB is untouched.
- `AGENTS.md` (Lovable block) says not to add `supabase/migrations`; we deliberately do (own Supabase). If Lovable auto-applies this folder to its Cloud DB it may conflict; keep Lovable away from the DB.
- `supabase/config.toml` still has the Lovable `project_id`; `supabase link` will replace it.
- The copilot's real-model behaviour (tool choice, JSON discipline) is untested; Gemini function-calling schema may need small tweaks.
- Edge function imports use `.ts` extensions and `npm:` specifiers (Deno). Not deployed or run under Deno yet.
- Local pglite is slow (about 10–30 s per heavy call), so the local eval takes a while; production Postgres is much faster. If the SQL views feel slow on Supabase, add indexes or materialise them.
- 2027 pace uses the deck gate thresholds (51/78/90) at gate dates, and the 2025 curve at other dates.

## Open questions (for the owner)
- Confirm the forecast method (see deck corrections) and the bets-to-expected haircut.
- Provider choice (Gemini/Claude) and key.
- Are internal/staff/test registrations meant to count in "confirmed" at campaign level? (They have no campaign, so campaign rows sum to 2,500 while the headline is 2,540.)
