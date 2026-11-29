# ZENITH Growth Center

A web app for a college business summit's growth team to **measure**, **diagnose**, **decide** and **execute** an attendee-growth campaign, with an embedded, data-grounded AI copilot.

Built for the RISA Labs Growth APM assignment (Part 2, Challenge A: Attendee Growth). Source data: `Attendee_Dataset.xlsx` (CampusFest 2025, fictional). Plan: ZENITH '27, Kolkata, 12–14 Mar 2027.

> Everything labelled **Source** is observed 2025 data. Everything labelled **Assumed** or **Simulated** is a 2027 plan value or a demo input. The app never mixes them silently.

## What is in the product

| Area | Page | What it does |
|---|---|---|
| Measure | Overview, Funnel | KPIs, 2025 funnel with step conversion, show-up, Day 1 vs Day 2, engagement vs show-up, spend timing, registration pace vs gates, 2025 vs 2027 expected funnel |
| Diagnose | Funnel, Campaigns | Biggest drop-off with a plain-English reason, top/under-performing campaign, paid vs partner channel groups, per-campaign drawer, priority labels |
| Decide | Campaigns, Gates & Decisions | Budget simulator, pace vs the 2025 curve scaled to target, Scale / Change / Stop thresholds per bet with a verdict checker, forecast |
| Execute | Tasks, Gates & Decisions | Tasks with owner, deadline, priority and status; AI proposals inbox (approve/reject); activity log; weekly campaign metrics entry |
| AI | AI Assistant | Chat copilot with evidence, assumptions, missing data and confirm-before-act proposals |
| Admin | Data, Users | Browser xlsx import / reset / row editing / data checks; user and role management |

Roles (stored in `user_roles`, enforced by Postgres RLS, not just hidden in the UI):

- **Admin**: everything, plus users, data import/reset, targets, budget, thresholds.
- **Manager**: create/edit tasks, weekly metrics, plan lines; approve AI-suggested actions.
- **Member**: read-only; may only change the **status** of tasks assigned to them (enforced by a trigger).

Demo logins: `manager@zenith.demo` and `member@zenith.demo`, password `Demo@1234`. The sign-in page also offers an **Admin Preview** that uses the restricted Member identity to display Admin screens without granting Admin permissions. Admin Preview actions (target saves, user/role changes, data imports, resets and row edits) open an access-request prompt instead of executing. The real Admin can review the email request and create an appropriately authorized account separately.

## Data sources and what is not in them

- `Attendee_Dataset.xlsx`, 11 sheets, 28,063 rows, stored raw as `jsonb` in `src_*` tables so every source column is kept and editable. Views map the real column names and drop repeated import-copy IDs.
- **Not in the data** (the app and copilot say so instead of guessing): college, city, referral codes, reconfirmation replies, ticket prices/revenue.
- 2027 plan values come from the strategy deck (budget ₹3L, targets 2,460 / ~2,900 / 3,200, seat cap 2,200/day, the five bets, gates G1–G5, thresholds). They are **Assumed**.
- 2027 weekly registrations are **Simulated** demo inputs (`weekly_metrics`, rows marked Simulated) until real weekly numbers are entered.

## Definitions and calculations (the "basis" shown in the UI and by the copilot)

All arithmetic is done in SQL (`supabase/migrations`); the UI only formats values or takes simple ratios. Reviewers can change any source row and every number follows.

| Metric | Definition | 2025 result |
|---|---|---|
| Reach | Sum of `reported_reach` (not unique people) | 666,297 |
| Identified | Distinct external people | 3,625 |
| Registered | Distinct external people with a registration | 2,800 |
| Confirmed | Latest status version before event start is `confirmed`, **all person types** | 2,540 (external-only 2,500) |
| Attended | Distinct external people with an admitted + verified check-in (repeat IDs counted once) | 2,050 (Day 1 1,430, Day 2 1,345, both days 725, 125 walk-ins) |
| **Show-up** | **Confirmed people who attended ÷ confirmed** | **1,925 ÷ 2,540 = 75.8%** |
| Cost per attendee | Marketing spend ÷ unique attendees | ₹2,74,000 ÷ 2,050 = ₹134 |
| Pace "T-N" | Share of final registrants who registered **before** (event start date − N days) | T-30 51.4%, T-14 78.2%, T-7 90.0% |
| Engagement vs show-up | Share of **registered** people who attended, by engagement actions before the event | 1–2: 61.3%, 3–4: 73.0%, 5+: 69.9% |
| Paid (Paid Social + Creator Partners) | ₹1,52,000 ÷ 515 attendees | ₹295 per attendee, show-up 50% of registered (59% of confirmed) |
| Partner channels (5 non-paid) | ₹1,22,000 ÷ 1,410 attendees | ₹87 per attendee, campaigns' show-up 75–86% of registered |
| Spend before T-30 | Spend with activity date before (start date − 30) | 64.8% |

Total attended (2,050) includes walk-ins and unconfirmed people, so it is **never** divided by confirmed to produce show-up.

### 2027 pace, forecast and gates (Assumed / Simulated)

1. 2027 registration goal for a target = target attendees ÷ 2025 attendees-per-registrant (2,050 ÷ 2,800 = 0.732).
2. Lines at a date = goal × the 2025 curve share at that date; base / expected / stretch.
3. Rule: on or above the stretch line → **scale**; between base and stretch → **change**; below base → **release the reserve + local push**.
4. Forecast = registrations ÷ curve share × 0.732 (run-rate), plus an explicit, editable assumption `plan_event.forecast_recovery = 0.37` of the shortfall to the expected target (planned levers recovering part of the gap). At G2 (1,743 registrations = 44% vs the 51% curve) this gives **~2,649**, matching the deck's ~2,650.
5. Gates G2–G4 compare against the deck thresholds 51 / 78 / 90%.

## Prioritisation framework

- **Campaigns** (Campaigns page): cheaper than the all-campaign average **and** ≥ 75% show-up → *Scale*; reliable but costly → *Fix cost*; costly **and** < 60% show-up → *Retarget / cut*; else *Watch*.
- **2027 bets**: each has a Scale / Change / Stop threshold and a checkpoint (College contingents, Hype Engine, Commitment Engine, Referral squads, Road to ZENITH pilot). `evaluate_bet` applies them.
- **Budget moves**: `simulate_reallocation` estimates added attendees at the destination line's planned cost per added attendee (and an optimistic case at the 2025 channel rate). It never changes data.

## The AI copilot

Supabase Edge Function `copilot` (`supabase/functions/copilot`). No fine-tuning: it is **grounded by tool calling** over typed tools backed by SQL.

- **Tools**: `get_funnel`, `get_summary_as_of`, `get_campaign_metrics`, `compare_campaigns`, `get_engagement_showup`, `get_spend_timing`, `get_registration_pace`, `get_pace_vs_target`, `get_gate_status`, `get_budget`, `get_plan_details`, `list_tasks`, `evaluate_bet`, `simulate_reallocation`, `check_data_availability`, `create_task_draft`, `propose_reallocation`.
- **Contract**: every reply is `{ reply, citations[], assumptions[], missing_data[], proposed_action? }`. Citations point to the tool results (evidence IDs) with Source/Assumed/Simulated provenance.
- **Grounding rules** (system prompt + code): numbers only from tool results in the same turn; the model never does arithmetic; a soft check flags numbers in the reply that appear in no tool result (`grounding.ungrounded_numbers`); unknown topics go through `check_data_availability` and the reply says plainly that the data cannot answer.
- **Follow-ups** use the stored conversation history; numbers are always re-queried so edited data is reflected.
- **Execution with confirmation**: the copilot can only create a **pending proposal** (`ai_proposals`). An Admin or Manager confirms it in the UI (`approve_proposal` checks the role in the database). Approval applies the budget move, creates the task and writes the activity log. Members can ask and see proposals but cannot confirm.
- **Swappable provider**: set `LLM_PROVIDER` to `gemini`, `claude` or `mock`. `LLM_API_KEY` is read from a Supabase secret and never reaches the browser. Adapters live in `llm.ts`; the rest of the code does not know the vendor. `mock` is a deterministic offline stand-in used to test the pipeline without a key.

### Demo workflow (end to end)

1. Gates page: G2 shows **44% vs the 51% curve**, forecast **~2,650**, rule verdict *change*.
2. AI Assistant: "We are at 44% registered at G2 against the 51% curve. What should we do?" It reads pace, campaigns and simulates; it proposes moving **₹10K from the scale-up reserve to Referral squads** with the expected gain and a follow-up task.
3. Sign in as Manager, press **Confirm**: the budget lines change, a task is created (tagged AI-suggested) and the action appears in the Activity log. As Member the Confirm button is absent and the database refuses the approval.
4. Follow-up: "Which one has the better show-up?" and an unanswerable one: "Which college sent the most attendees?" (it declines and lists what is missing).

## Evaluation

`eval/questions.json` holds 48 questions: normal, calculation, follow-up (multi-turn), changed-data (the runner edits rows, asks, then reverts), unanswerable, and action/role checks. **Expected values are computed from the xlsx** by `scripts/build-eval.mjs` (never typed by hand).

```powershell
npm run build:eval -- "C:\path\Attendee Dataset.xlsx"                 # regenerate expected answers from the data
npm run eval:local -- "C:\path\Attendee Dataset.xlsx"                 # offline: in-memory Postgres + mock model, no keys
$env:LLM_PROVIDER="gemini"; $env:LLM_API_KEY="..."; npm run eval:local -- "C:\path\Attendee Dataset.xlsx"   # real model, local DB
npm run eval:remote                                                    # deployed function + your Supabase project
```

The SQL layer is verified separately: `npm run verify:sql -- "<xlsx>"` applies all migrations to in-memory Postgres (PGlite), loads the workbook and compares **105 checks** against an independent JavaScript computation (`scripts/lib/truth.mjs`), plus RLS and the propose → approve → task workflow.

## Setup

Requires Node 20+ and a [Supabase](https://supabase.com) project.

```powershell
npm install
copy .env.example .env.local     # fill in the values; never commit .env.local
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push             # applies supabase/migrations (schema, RLS, metrics, 2027 plan seed)
npm run seed -- "C:\path\Attendee Dataset.xlsx"            # dry run
npm run seed -- "C:\path\Attendee Dataset.xlsx" --apply    # loads 28,063 rows + the 3 demo users
npx supabase secrets set LLM_PROVIDER=gemini LLM_API_KEY=<key>   # optional LLM_MODEL
npx supabase functions deploy copilot
npm run dev
```

Alternatively, an admin can import the workbook in the browser (Data page); both paths use the same timezone-safe parser. Regenerate `src/integrations/supabase/types.ts` with `npx supabase gen types typescript --linked` after the migrations are applied.

## Tools, plans and what was reused

React + TypeScript + TanStack Start/Router/Query, Tailwind + shadcn/ui, Recharts, SheetJS (xlsx), Supabase (Postgres, Auth, RLS, Edge Functions), PGlite (offline SQL tests), Vitest. Gemini via Google AI Studio or Claude through the provider adapters. Started from a Lovable scaffold (auth shell, Overview, Data page); the schema, metric layer, copilot, evals and the remaining pages were written and verified here. Free tiers are sufficient.

## Known limitations

- 2027 numbers are plan assumptions and simulated demo inputs, not observations. The forecast's `forecast_recovery = 0.37` is calibrated to the deck's ~2,650 and should be replaced by the deck's actual method if different.
- The bets sum to +1,150 net attendees on a 2,460 base, more than the expected ~2,900; the deck presumably applies an overlap/haircut that is not modelled.
- Cost per attendee is spend ÷ attributed unique attendees; walk-ins carry no recorded acquisition cost.
- Simulations assume linear yield (no diminishing returns).
- The mock model validates the pipeline, not language quality; run the eval with a real provider before relying on it.
- Reach is summed platform-reported reach, not unique people.

## Deploy on Vercel

1. Import the GitHub repo in Vercel (framework preset: Other/auto; build command `npm run build`). Nitro auto-selects the Vercel output on Vercel. If it does not, add `NITRO_PRESET=vercel`.
2. Environment variables (Project Settings → Environment Variables, all environments):
   - Build + browser: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`
   - Server functions (demo-login and user creation): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (secret, server-only)
   - The LLM key is **not** a Vercel variable: it lives in Supabase secrets (`LLM_API_KEY`, `LLM_PROVIDER`, `LLM_MODEL`) and is only read by the edge function.
3. Redeploy. Sign in with a demo login; the Data page "Data checks" card should show all green.
