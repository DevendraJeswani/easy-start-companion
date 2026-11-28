-- Helpers for the copilot tools.

create or replace function public.resolve_user(p_email text) returns uuid
language sql stable security invoker set search_path = public as $$
  select id from public.profiles where lower(email) = lower(p_email) or lower(email) like lower(p_email) || '@%' limit 1
$$;

create or replace function public.get_plan_details() returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'basis', '2027 plan values are Assumed (plan_event, plan_items, plan_gates, plan_thresholds)',
    'event', (select to_jsonb(e) - 'id' - 'updated_at' from public.plan_event e limit 1),
    'summary', public.plan_summary(),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'budget', budget, 'expected_added', expected_added, 'status', status, 'description', description) order by sort) from public.plan_items), '[]'::jsonb),
    'gates', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'date', gate_date, 'threshold_pct', threshold_pct, 'title', title, 'criteria', criteria) order by sort) from public.plan_gates), '[]'::jsonb),
    'thresholds', coalesce((select jsonb_agg(to_jsonb(t)) from public.plan_thresholds t), '[]'::jsonb))
$$;

grant execute on function public.resolve_user(text), public.get_plan_details() to authenticated, service_role;
