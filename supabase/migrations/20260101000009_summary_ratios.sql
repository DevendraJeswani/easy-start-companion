-- Headline counts plus the two ratios the copilot is asked about most, so the model never has to divide.
create or replace function public.get_summary(p_campaign text default null, p_to date default null) returns jsonb
language sql stable set search_path = public as $$
  select s || jsonb_build_object(
    'show_up_pct', round(100.0 * (s->>'confirmed_attended')::numeric / nullif((s->>'confirmed')::numeric, 0), 1),
    'show_up_basis', 'confirmed people who attended ÷ confirmed',
    'cost_per_attendee', round((s->>'spend')::numeric / nullif((s->>'attended')::numeric, 0)))
  from (select public.metrics_summary(p_campaign, null, p_to) as s) x
$$;
grant execute on function public.get_summary(text, date) to authenticated, service_role;
