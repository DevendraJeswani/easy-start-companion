# PROGRESS

_Last updated: autonomous session 1. Read this first when continuing._

## Definitions fixed by the product owner (shown as "basis" in UI + copilot)
1. **Confirmed = 2,540** (latest status before event start, ALL person types; external-only = 2,500). **Show-up = confirmed people who attended ÷ confirmed = 1,925 ÷ 2,540 = 75.8%**. Total attended 2,050 (incl. 125 walk-ins and unconfirmed) is shown separately and is never divided by confirmed.
2. **Pace T-N** = share of final registrants who registered *before* (event-start date − N days): T-30 51.4 / T-14 78.2 / T-7 90.0 %.
3. **Engagement vs show-up** base = *registered* people: 1–2 actions 61.3%, 3–4 73.0%, 5+ 69.9%.
4. **Channels**: "Paid (Paid Social + Creator Partners)" ₹295/attendee, 50% show-up of registered (59% of confirmed). "Partner channels (5 non-paid)" ₹87/attendee, campaigns' show-up 75–86% of registered. Every campaign is also shown alone (Paid Social alone ₹274).

## Deck corrections for you
- Engagement: the deck's "5+ actions = 78%" is not reproducible on the registered base (69.9%); 78–79% only appears on the *confirmed* base. Use 69.9% (registered base) or restate all three buckets on the confirmed base (70 / 80 / 79).
- "Show-up 76%" is 1,925 ÷ 2,540 (75.8%). 2,050 ÷ 2,540 = 80.7% is NOT show-up.
- Bets add up to +1,150 net (+1,400 gross) on a 2,460 base = 3,610, but the deck's expected is ~2,900 / stretch 3,200. The deck must apply an overlap/haircut that is not in the data I was given.
- Deck forecast "~2,650" at G2 (44% vs 51%) is **not** reproducible by straight scaling (2,900 × 44/51 ≈ 2,502). I added an explicit, editable assumption `plan_event.forecast_recovery = 0.37` (share of the shortfall recovered by already-planned levers) which yields 2,649. Please confirm or replace with the deck's real method.

## Done
- [x] Base build/test/dev-server verified (TanStack Start, Lovable Cloud origin).
- [x] `supabase/migrations/` 0001–0005: base schema rebuilt for an EMPTY project (roles, RLS, src_* tables, import/reset), workflow schema (task assignee + member-status-only RLS, weekly_metrics, ai_proposals, activity_log, conversations, thresholds), metric layer (views + `metrics_summary`, `registration_pace`, ...), growth functions (`get_funnel`, `get_campaign_metrics`, `compare_campaigns`, `get_pace_vs_target`, `get_gate_status`, `get_budget`, `list_tasks`, `evaluate_bet`, `simulate_reallocation`, `engagement_showup`, `spend_timing`), 2027 plan seed.
- [x] `npm run verify:sql -- "<xlsx>"` applies all migrations to in-memory Postgres (PGlite, no DB needed), loads the xlsx and checks SQL vs `scripts/lib/truth.mjs` (independent JS computation) + RLS + the propose→approve→task workflow. **105/105 pass.**
- [x] `npm run truth -- "<xlsx>"` prints ground-truth metrics.
- [x] Browser import now uses timezone-independent date parsing (`src/lib/xlsx-parse.ts`), fixing SheetJS' machine-dependent seconds drift.

## In progress / next (in order)
- [x] `npm run seed -- "<xlsx>" [--apply]` (dry-run by default; --apply loads 28,063 rows + 3 demo users into the project in .env.local; refuses non-empty tables).
4. copilot edge function + chat UI · 5. evaluation set + runner · 6. Funnel/Campaigns/Tasks/Gates/Users pages · 7. README.

## Known issues / risks
- Nothing has been applied to any hosted database yet. The Lovable Cloud DB is untouched.
- `AGENTS.md` (Lovable block) says not to add `supabase/migrations`; we deliberately do (own Supabase project). If Lovable auto-applies this folder to its Cloud DB the base migration is idempotent where cheap but may conflict; keep Lovable out of the DB.
- `.env` (committed, Lovable-managed) still points at Lovable Cloud. Use `.env.local` for the own project.
- Overview still derives show-up as attended ÷ confirmed in `src/lib/metrics.ts` — being fixed with the pages work.

## Open questions (for the owner)
- Confirm forecast method (see deck corrections).
- Which provider for the copilot (Gemini/Claude) and the key (`LLM_API_KEY`).
