<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## ZENITH Growth Center rules
- Every KPI comes from the SQL metric layer (views `v_*` and functions `metrics_summary`, `metrics_daily`, `registration_pace`, `target_on`, `plan_summary`); UI only formats or takes simple ratios of those values. Why: reviewers edit data and every number must follow.
- Source sheets are stored raw as `jsonb data` in one `src_*` table per sheet; views map the real column names and dedupe repeated source IDs. Why: keeps every source column and lets admins edit any field.
- Metric definitions follow the dataset field guide: external people only, attendance = admitted + verified check-in, latest status version before event start, targets by effective_at.
- Roles live in `user_roles`; RLS enforces admin (source data, plan event/gates), manager+admin (plan items, tasks); members are read-only in the database, and the UI hides controls too.
- 2025 numbers carry a "Source" tag; 2027 numbers carry "Assumed" or "Simulated" (`ProvTag`). Why: sourced facts and assumptions must stay visually distinct.
- Demo accounts are created on demand by the `prepareDemoAccount` server function (fixed emails, fixed roles).
