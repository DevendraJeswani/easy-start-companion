-- Reporting ownership, approvals and role-scoped weekly reporting.
alter table public.profiles
  add column if not exists reporting_manager_id uuid references public.profiles(id) on delete set null;

alter table public.weekly_metrics
  add column if not exists reporting_owner text,
  add column if not exists assigned_manager_id uuid references public.profiles(id) on delete set null,
  add column if not exists status text not null default 'approved',
  add column if not exists submitted_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_at timestamptz;

alter table public.weekly_metrics drop constraint if exists weekly_metrics_status_check;
alter table public.weekly_metrics add constraint weekly_metrics_status_check
  check (status in ('pending','approved','rejected'));

update public.weekly_metrics w
set reporting_owner = coalesce(nullif(p.full_name,''), p.email, 'Existing report')
from public.profiles p
where w.entered_by = p.id and w.reporting_owner is null;

update public.weekly_metrics
set status = 'approved', approved_at = coalesce(approved_at, created_at)
where status is null or status = '';

create index if not exists weekly_metrics_status_week_idx on public.weekly_metrics(status, week_ending desc);
create index if not exists weekly_metrics_assigned_manager_idx on public.weekly_metrics(assigned_manager_id, status);


create or replace function public.list_reporting_managers()
returns table(id uuid, label text) language sql stable security definer set search_path = public as $$
  select ranked.id, 'Demo Manager ' || ranked.n::text as label
  from (
    select p.id, row_number() over (order by p.email nulls last, p.id) as n
    from public.profiles p
    where exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = 'manager')
  ) ranked where ranked.n <= 5 order by ranked.n
$$;
revoke execute on function public.list_reporting_managers() from public, anon;
grant execute on function public.list_reporting_managers() to authenticated, service_role;

-- Only admins can assign reporting managers. The selected person must have the manager role.
create or replace function public.set_reporting_manager(p_user uuid, p_manager uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only admins can assign reporting managers'; end if;
  if p_user = p_manager then raise exception 'A user cannot report to themselves'; end if;
  if p_manager is not null and not public.has_role(p_manager, 'manager') and not public.has_role(p_manager, 'admin') then
    raise exception 'Reporting manager must have a manager or admin role';
  end if;
  update public.profiles set reporting_manager_id = p_manager where id = p_user;
  if not found then raise exception 'User profile not found'; end if;
  perform public.log_activity('reporting_manager_changed', 'user', p_user::text,
    case when p_manager is null then 'Reporting manager removed' else 'Reporting manager assigned' end,
    jsonb_build_object('reporting_manager_id', p_manager));
end $$;

-- Member submissions are separate from the official one-row-per-week metrics table.
create table if not exists public.weekly_report_submissions (
  id uuid primary key default gen_random_uuid(),
  week_ending date not null,
  registrations_cum integer not null check (registrations_cum >= 0),
  spend_cum numeric check (spend_cum is null or spend_cum >= 0),
  reporting_owner text not null,
  submitted_by uuid not null references public.profiles(id) on delete cascade,
  assigned_manager_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.weekly_report_submissions enable row level security;
drop policy if exists "read own or assigned weekly submissions" on public.weekly_report_submissions;
create policy "read own or assigned weekly submissions" on public.weekly_report_submissions
  for select to authenticated using (submitted_by = (select auth.uid())
    or assigned_manager_id = (select auth.uid())
    or (select public.has_role((select auth.uid()), 'admin')));
create index if not exists weekly_report_submissions_manager_status_idx
  on public.weekly_report_submissions(assigned_manager_id, status, created_at desc);

create or replace function public.submit_weekly_report(
  p_week_ending date, p_registrations_cum integer, p_spend_cum numeric default null, p_manager uuid default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_role public.app_role; v_manager uuid; v_owner text; v_id uuid;
begin
  select role into v_role from public.user_roles where user_id = auth.uid() limit 1;
  if v_role is null then raise exception 'Sign in required'; end if;
  select reporting_manager_id, coalesce(nullif(full_name,''), email, 'Unknown') into v_manager, v_owner
    from public.profiles where id = auth.uid();
  if p_week_ending is null or p_registrations_cum < 0 or (p_spend_cum is not null and p_spend_cum < 0) then
    raise exception 'Enter a valid week, registration count and spend';
  end if;
  if v_role = 'member' then
    if v_manager is null then raise exception 'No reporting manager is assigned. Ask an admin to assign one before submitting a report'; end if;
    if p_manager is not null and p_manager <> v_manager then raise exception 'You cannot change your reporting manager. Ask an admin to update your assignment'; end if;
    if not public.has_role(v_manager, 'manager') then
      raise exception 'Your assigned reporting manager is no longer active';
    end if;
    insert into public.weekly_report_submissions(week_ending, registrations_cum, spend_cum, reporting_owner, submitted_by, assigned_manager_id)
    values (p_week_ending, p_registrations_cum, p_spend_cum, v_owner, auth.uid(), v_manager)
    returning id into v_id;
    perform public.log_activity('weekly_report_submitted', 'weekly_report_submission', v_id::text,
      'Weekly report submitted for approval', jsonb_build_object('week_ending', p_week_ending, 'assigned_manager_id', v_manager));
    return jsonb_build_object('id', v_id, 'status', 'pending');
  elsif v_role = 'manager' then
    if p_week_ending < current_date - 7 then raise exception 'Managers can only submit or correct recent reporting weeks; admins handle historical corrections'; end if;
    if exists (select 1 from public.weekly_metrics where week_ending = p_week_ending and entered_by <> auth.uid()) then
      raise exception 'This reporting week is owned by another user. Ask an admin to correct it';
    end if;
  end if;
  insert into public.weekly_metrics(week_ending, registrations_cum, spend_cum, source, notes, entered_by,
    reporting_owner, assigned_manager_id, status, submitted_by, approved_by, approved_at)
  values (p_week_ending, p_registrations_cum, p_spend_cum, 'Actual', null, auth.uid(),
    v_owner, null, 'approved', auth.uid(), auth.uid(), now())
  on conflict (week_ending) do update set registrations_cum = excluded.registrations_cum,
    spend_cum = excluded.spend_cum, entered_by = auth.uid(), reporting_owner = excluded.reporting_owner,
    assigned_manager_id = null, status = 'approved', submitted_by = auth.uid(),
    approved_by = auth.uid(), approved_at = now()
  returning id into v_id;
  perform public.log_activity('weekly_report_saved', 'weekly_metric', v_id::text,
    'Weekly report saved', jsonb_build_object('week_ending', p_week_ending));
  return jsonb_build_object('id', v_id, 'status', 'approved');
end $$;

create or replace function public.decide_weekly_report(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare w public.weekly_report_submissions;
begin
  if not public.has_role(auth.uid(), 'admin') and not public.has_role(auth.uid(), 'manager') then
    raise exception 'Only a reporting manager or admin can approve reports';
  end if;
  select * into w from public.weekly_report_submissions where id = p_id for update;
  if not found or w.status <> 'pending' then raise exception 'This report is no longer pending'; end if;
  if not public.has_role(auth.uid(), 'admin') and w.assigned_manager_id <> auth.uid() then
    raise exception 'Only the assigned reporting manager can approve this report';
  end if;
  update public.weekly_report_submissions set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now() where id = p_id;
  if p_approve then
    insert into public.weekly_metrics(week_ending, registrations_cum, spend_cum, source, notes, entered_by,
      reporting_owner, assigned_manager_id, status, submitted_by, approved_by, approved_at)
    values (w.week_ending, w.registrations_cum, w.spend_cum, 'Actual', null, w.submitted_by,
      w.reporting_owner, w.assigned_manager_id, 'approved', w.submitted_by, auth.uid(), now())
    on conflict (week_ending) do update set registrations_cum = excluded.registrations_cum,
      spend_cum = excluded.spend_cum, entered_by = excluded.entered_by,
      reporting_owner = excluded.reporting_owner, assigned_manager_id = excluded.assigned_manager_id,
      status = 'approved', submitted_by = excluded.submitted_by,
      approved_by = auth.uid(), approved_at = now();
  end if;
  perform public.log_activity(case when p_approve then 'weekly_report_approved' else 'weekly_report_rejected' end,
    'weekly_report_submission', p_id::text,
    case when p_approve then 'Weekly report approved and applied to official metrics' else 'Weekly report rejected' end,
    jsonb_build_object('week_ending', w.week_ending, 'submitted_by', w.submitted_by));
end $$;

-- Replace broad manager write access. Mutations must use the guarded RPCs above.
drop policy if exists "editors write weekly" on public.weekly_metrics;
drop policy if exists "admins manage weekly metrics" on public.weekly_metrics;
create policy "admins manage weekly metrics" on public.weekly_metrics for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "roles read weekly" on public.weekly_metrics;
create policy "role scoped weekly reads" on public.weekly_metrics for select to authenticated
  using (
    (select public.has_role((select auth.uid()), 'admin'))
    or (select public.has_role((select auth.uid()), 'manager'))
    or submitted_by = (select auth.uid())
  );

revoke execute on function public.set_reporting_manager(uuid, uuid) from public, anon;
revoke execute on function public.submit_weekly_report(date, integer, numeric, uuid) from public, anon;
revoke execute on function public.decide_weekly_report(uuid, boolean) from public, anon;
grant execute on function public.set_reporting_manager(uuid, uuid),
  public.submit_weekly_report(date, integer, numeric, uuid),
  public.decide_weekly_report(uuid, boolean) to authenticated, service_role;

-- Only approved weekly submissions feed the forecast, gate status and budget.
create or replace function public.get_pace_vs_target(p_gate text default null, p_as_of date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ev public.plan_event; gt public.plan_gates; w public.weekly_metrics; s jsonb; ratio numeric; as_of date; n int; curve numeric;
  goal_b numeric; goal_e numeric; goal_s numeric; run numeric; fc numeric; miss jsonb := '[]'::jsonb; verdict text; pos text; actual_pct numeric;
begin
  select * into ev from public.plan_event limit 1;
  if ev.id is null then return jsonb_build_object('error', 'No 2027 plan loaded', 'missing_data', jsonb_build_array('plan_event is empty')); end if;
  s := public.metrics_summary();
  if s ? 'error' or (s->>'registered')::numeric = 0 then
    return jsonb_build_object('error', '2025 data not imported, so the pace curve and registration-to-attendee ratio are unavailable', 'missing_data', jsonb_build_array('2025 source data'));
  end if;
  ratio := (s->>'attended')::numeric / (s->>'registered')::numeric;
  if p_gate is not null then select * into gt from public.plan_gates where code = upper(p_gate); end if;
  as_of := coalesce(p_as_of, gt.gate_date, (select max(week_ending) from public.weekly_metrics where status = 'approved'));
  if as_of is null then return jsonb_build_object('error', 'No approved 2027 weekly metrics entered yet', 'missing_data', jsonb_build_array('approved 2027 weekly reports')); end if;
  select * into w from public.weekly_metrics where status = 'approved' and week_ending <= as_of order by week_ending desc limit 1;
  if w.id is null then return jsonb_build_object('error', 'No approved weekly metrics on or before ' || as_of, 'missing_data', jsonb_build_array('approved 2027 weekly reports')); end if;
  n := ev.start_date - as_of;
  curve := coalesce(gt.threshold_pct, (select pct from public.registration_pace() where days_before = least(greatest(n, 0), 120)));
  goal_b := ev.target_base / ratio; goal_e := ev.target_expected / ratio; goal_s := ev.target_stretch / ratio;
  actual_pct := 100 * w.registrations_cum / goal_e;
  run := w.registrations_cum / (curve / 100) * ratio;
  fc := run + ev.forecast_recovery * greatest(0, ev.target_expected - run);
  if w.registrations_cum >= goal_s * curve / 100 then verdict := 'scale'; pos := 'on or above the stretch line';
  elsif w.registrations_cum >= goal_b * curve / 100 then verdict := 'change'; pos := 'between the base and stretch lines';
  else verdict := 'release_reserve_and_local_push'; pos := 'below the base line'; end if;
  return jsonb_build_object(
    'basis', '2027 registrations use approved weekly reports. Curve = share of final 2025 registrants registered before (event start date - N days)' ||
             case when gt.threshold_pct is not null then '; gate ' || gt.code || ' uses the deck threshold of ' || gt.threshold_pct || '%.' else '.' end,
    'as_of', as_of, 'days_before_event', n, 'gate', gt.code, 'data_week', w.week_ending, 'data_source', w.source,
    'registrations_cum', w.registrations_cum, 'curve_pct', curve, 'actual_pct_of_expected_goal', round(actual_pct, 1),
    'gap_pts', round(actual_pct - curve, 1),
    'registration_goals', jsonb_build_object('base', round(goal_b), 'expected', round(goal_e), 'stretch', round(goal_s)),
    'lines_at_this_date', jsonb_build_object('base', round(goal_b * curve / 100), 'expected', round(goal_e * curve / 100), 'stretch', round(goal_s * curve / 100)),
    'position', pos, 'rule_verdict', verdict, 'attendees_per_registrant_2025', round(ratio, 4),
    'run_rate_forecast', round(run), 'forecast_recovery_assumed', ev.forecast_recovery, 'forecast_attendees', round(fc),
    'targets', jsonb_build_object('base', ev.target_base, 'expected', ev.target_expected, 'stretch', ev.target_stretch),
    'forecast_vs_expected', round(fc - ev.target_expected), 'forecast_vs_base', round(fc - ev.target_base),
    'seat_cap_per_day', ev.seat_cap_per_day,
    'assumptions', jsonb_build_array(
      'Final attendees = registrations ÷ curve share × 2025 attendees-per-registrant (' || round(ratio, 3) || ')',
      'Forecast adds ' || round(ev.forecast_recovery * 100) || '% of the shortfall to the expected target, assuming planned levers recover that share (Assumed, editable on plan_event.forecast_recovery)'),
    'missing_data', miss);
end $$;

create or replace function public.get_gate_status(p_as_of date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ev public.plan_event; s jsonb; ratio numeric; as_of date; out jsonb := '[]'::jsonb; g record; w public.weekly_metrics; act numeric; st text;
begin
  select * into ev from public.plan_event limit 1;
  s := public.metrics_summary();
  if ev.id is null or s ? 'error' or (s->>'registered')::numeric = 0 then return jsonb_build_object('error', 'Plan or 2025 data missing', 'missing_data', jsonb_build_array('plan_event','2025 source data')); end if;
  ratio := (s->>'attended')::numeric / (s->>'registered')::numeric;
  as_of := coalesce(p_as_of, (select max(week_ending) from public.weekly_metrics where status = 'approved'), current_date);
  for g in select * from public.plan_gates order by sort, gate_date loop
    select * into w from public.weekly_metrics where status = 'approved' and week_ending <= least(g.gate_date, as_of) order by week_ending desc limit 1;
    act := case when w.id is not null then round(100 * w.registrations_cum / (ev.target_expected / ratio), 1) end;
    st := case when g.gate_date > as_of then 'upcoming' when g.threshold_pct is null then 'checkpoint'
               when act is null then 'no_data' when act >= g.threshold_pct then 'met' else 'missed' end;
    out := out || jsonb_build_object('code', g.code, 'title', g.title, 'gate_date', g.gate_date, 'criteria', g.criteria,
      'threshold_pct', g.threshold_pct, 'actual_pct', act, 'status', st, 'days_to_gate', g.gate_date - as_of);
  end loop;
  return jsonb_build_object('basis', 'Actual % uses approved weekly registrations; 2027 inputs are pending until approved', 'as_of', as_of, 'gates', out);
end $$;

create or replace function public.get_budget() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare ev public.plan_event; alloc numeric; spent numeric; sp25 jsonb;
begin
  select * into ev from public.plan_event limit 1;
  select coalesce(sum(budget),0) into alloc from public.plan_items;
  select spend_cum into spent from public.weekly_metrics where status = 'approved' order by week_ending desc limit 1;
  return jsonb_build_object(
    'basis', '2027 lines are Assumed (plan_items); 2027 spend to date uses approved weekly reports; 2025 spend is Source',
    'budget_2027', ev.marketing_budget, 'allocated', alloc, 'unallocated', ev.marketing_budget - alloc,
    'spent_to_date_2027', spent, 'reserve', (select coalesce(sum(budget),0) from public.plan_items where kind = 'reserve'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'budget', budget, 'expected_added', expected_added,
      'planned_cost_per_added_attendee', round(budget / nullif(expected_added, 0))) order by sort) from public.plan_items), '[]'::jsonb),
    'spend_2025', public.spend_timing(),
    'spend_2025_by_campaign', (select jsonb_agg(jsonb_build_object('campaign', c.name, 'spend', coalesce(x.s,0)) order by c.campaign_id)
      from public.v_campaigns c left join (select campaign_id, sum(spend) s from public.v_marketing group by 1) x using (campaign_id)));
end $$;
