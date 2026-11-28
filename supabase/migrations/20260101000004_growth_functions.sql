-- Typed, SQL-backed growth functions. Every number the pages and the copilot show comes from here.
-- All arithmetic lives in SQL; callers only format. Each returns jsonb with a `basis` note where a base matters.

-- ---------- engagement vs show-up (base = REGISTERED people; deck's 5+ = 78% uses a different base) ----------
create or replace function public.engagement_showup() returns jsonb language sql stable set search_path = public as $$
  with ev as (select starts_at from public.v_event),
  reg as (select distinct g.person_id from public.v_registrations g join public.v_people p on p.person_id = g.person_id and p.person_type = 'external'),
  cnt as (select r.person_id, count(e.person_id)::int n from reg r cross join ev
          left join public.v_engagement e on e.person_id = r.person_id and e.occurred_at <= ev.starts_at group by r.person_id),
  att as (select distinct person_id from public.v_attended),
  b as (select case when n = 0 then '0 actions' when n <= 2 then '1–2 actions' when n <= 4 then '3–4 actions' else '5+ actions' end bucket,
               case when n = 0 then 0 when n <= 2 then 1 when n <= 4 then 2 else 3 end ord,
               (att.person_id is not null) as came
        from cnt left join att using (person_id))
  select jsonb_build_object(
    'basis', 'Share of REGISTERED people who attended, by number of identified engagement actions before event start',
    'buckets', coalesce((select jsonb_agg(jsonb_build_object('bucket', bucket, 'registered', total, 'attended', came,
         'show_up_pct', round(100.0 * came / total, 1)) order by ord)
       from (select bucket, ord, count(*) total, count(*) filter (where came) came from b group by bucket, ord) x), '[]'::jsonb))
$$;

-- ---------- spend timing ----------
create or replace function public.spend_timing() returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'basis', 'Share of total marketing spend with activity date before (event start date - 30 days)',
    'total_spend', coalesce(sum(spend), 0),
    'before_t30_spend', coalesce(sum(spend) filter (where d < e.start_date - 30), 0),
    'before_t30_pct', round(100 * coalesce(sum(spend) filter (where d < e.start_date - 30), 0) / nullif(sum(spend), 0), 1))
  from public.v_marketing m cross join public.v_event e group by e.start_date
$$;

-- ---------- funnel ----------
create or replace function public.get_funnel(p_campaign text default null, p_to date default null) returns jsonb
language plpgsql stable set search_path = public as $$
declare s jsonb; st jsonb := '[]'::jsonb; names text[] := array['reach','identified','registered','confirmed','attended'];
  labels text[] := array['Reach (platform-reported, not unique people)','Identified external people','Registered','Confirmed (latest status before event start)','Attended (unique admitted + verified)'];
  i int; cur numeric; prev numeric; worst text; worst_drop numeric := -1; drop numeric; conv numeric;
begin
  s := public.metrics_summary(p_campaign, null, p_to);
  if s ? 'error' then return jsonb_build_object('error', s->>'error', 'missing_data', jsonb_build_array('2025 source data is not imported')); end if;
  for i in 1..5 loop
    cur := (s->>names[i])::numeric;
    -- the attended step is judged as show-up: confirmed people who attended ÷ confirmed (never total attended ÷ confirmed)
    if i = 5 then cur := (s->>'confirmed_attended')::numeric; end if;
    if i > 1 then
      prev := (s->>names[i-1])::numeric; conv := case when prev > 0 then round(100 * cur / prev, 1) end;
      -- biggest leak is judged between person-level stages only (reach is not a count of people)
      if i > 2 and prev > 0 then drop := 100 - 100 * cur / prev; if drop > worst_drop then worst_drop := drop; worst := names[i-1] || ' → ' || names[i]; end if; end if;
    else conv := null; end if;
    if i = 5 then cur := (s->>'attended')::numeric; end if;
    st := st || jsonb_build_object('key', names[i], 'label', labels[i], 'value', cur, 'conversion_from_previous_pct', conv);
  end loop;
  return jsonb_build_object(
    'basis', 'External people only; confirmed counts all registrations (incl. internal/staff/test) whose latest status before event start is confirmed. Show-up = confirmed people who attended ÷ confirmed.',
    'stages', st,
    'summary', s,
    'show_up_pct', round(100.0 * (s->>'confirmed_attended')::numeric / nullif((s->>'confirmed')::numeric, 0), 1),
    'show_up_basis', 'confirmed people who attended ÷ confirmed',
    'attended_total', (s->>'attended')::int,
    'cost_per_attendee', round((s->>'spend')::numeric / nullif((s->>'attended')::numeric, 0)),
    'walk_ins', (s->>'walk_ins')::int,
    'both_days_pct', round(100.0 * (s->>'both_days')::numeric / nullif((s->>'attended')::numeric, 0), 1),
    'biggest_leak', jsonb_build_object('step', worst, 'drop_pct', round(worst_drop, 1)),
    'engagement', public.engagement_showup(),
    'spend_timing', public.spend_timing(),
    'not_in_data', jsonb_build_array('college','city','referral codes','reconfirmation replies','ticket prices'));
end $$;

-- ---------- campaigns and channel groups ----------
create or replace function public.get_campaign_metrics(p_campaign text default null) returns jsonb
language sql stable set search_path = public as $$
  with sp as (select campaign_id, sum(spend) spend, sum(reach) reach from public.v_marketing group by 1),
  ident as (select campaign_id, count(*) n from public.v_people where person_type = 'external' group by 1),
  reg as (select g.campaign_id, count(distinct g.person_id) n from public.v_registrations g join public.v_people p on p.person_id = g.person_id and p.person_type = 'external' group by 1),
  conf as (select g.campaign_id, count(*) n from public.v_reg_latest_status st join public.v_registrations g using (registration_id) where st.status = 'confirmed' group by 1),
  att as (select campaign_id, count(distinct person_id) n from public.v_attended group by 1),
  catt as (select g.campaign_id, count(distinct a.person_id) n from public.v_attended a
           join public.v_registrations g on g.person_id = a.person_id
           join public.v_reg_latest_status st on st.registration_id = g.registration_id and st.status = 'confirmed' group by 1),
  rows as (
    select c.campaign_id, c.name, c.channel, c.owner_name,
      coalesce(sp.spend,0) spend, coalesce(sp.reach,0) reach, coalesce(ident.n,0) identified, coalesce(reg.n,0) registered,
      coalesce(conf.n,0) confirmed, coalesce(att.n,0) attended, coalesce(catt.n,0) confirmed_attended,
      case when c.channel in ('paid_social','creators') then 'paid' else 'partner' end grp
    from public.v_campaigns c left join sp using (campaign_id) left join ident using (campaign_id) left join reg using (campaign_id)
    left join conf using (campaign_id) left join att using (campaign_id) left join catt using (campaign_id)
    where p_campaign is null or c.campaign_id = p_campaign),
  fin as (select *,
      round(spend / nullif(attended,0)) cost_per_attendee, round(spend / nullif(registered,0)) cost_per_registration,
      round(100.0 * attended / nullif(registered,0), 1) show_up_registered_pct,
      round(100.0 * confirmed_attended / nullif(confirmed,0), 1) show_up_confirmed_pct,
      round(100.0 * registered / nullif(identified,0), 1) identified_to_registered_pct from rows),
  g as (select grp, sum(spend) spend, sum(reach) reach, sum(identified) identified, sum(registered) registered, sum(confirmed) confirmed,
      sum(attended) attended, sum(confirmed_attended) confirmed_attended,
      min(show_up_registered_pct) show_up_min, max(show_up_registered_pct) show_up_max,
      jsonb_agg(name order by name) members from fin group by grp)
  select jsonb_build_object(
    'basis', 'Attended = unique verified admissions attributed to the check-in campaign; registered = external people by registration source; show-up shown on both bases (registered and confirmed)',
    'campaigns', coalesce((select jsonb_agg(to_jsonb(fin) - 'grp' order by cost_per_attendee nulls last) from fin), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object(
        'group', case grp when 'paid' then 'Paid (Paid Social + Creator Partners)' else 'Partner channels (5 non-paid)' end,
        'spend', spend, 'reach', reach, 'registered', registered, 'confirmed', confirmed, 'attended', attended,
        'cost_per_attendee', round(spend / nullif(attended,0)),
        'show_up_registered_pct', round(100.0 * attended / nullif(registered,0), 1),
        'show_up_confirmed_pct', round(100.0 * confirmed_attended / nullif(confirmed,0), 1),
        'campaign_show_up_range_pct', jsonb_build_array(show_up_min, show_up_max), 'members', members) order by grp desc) from g where p_campaign is null), '[]'::jsonb),
    'unattributed', jsonb_build_object('attended', (select coalesce(sum(n),0) from att where campaign_id is null),
       'note', 'Walk-ins and event-access identities have no campaign; they carry no recorded acquisition cost'),
    'not_in_data', jsonb_build_array('college','city','referral codes','reconfirmation replies','ticket prices'))
$$;

create or replace function public.compare_campaigns(p_a text, p_b text) returns jsonb language plpgsql stable set search_path = public as $$
declare m jsonb; a jsonb; b jsonb;
begin
  m := public.get_campaign_metrics(null);
  select x into a from jsonb_array_elements(m->'campaigns') x where x->>'campaign_id' = p_a or lower(x->>'name') = lower(p_a) limit 1;
  select x into b from jsonb_array_elements(m->'campaigns') x where x->>'campaign_id' = p_b or lower(x->>'name') = lower(p_b) limit 1;
  if a is null or b is null then return jsonb_build_object('error', 'Unknown campaign', 'known', (select jsonb_agg(x->>'name') from jsonb_array_elements(m->'campaigns') x)); end if;
  return jsonb_build_object('basis', m->>'basis', 'a', a, 'b', b,
    'cost_per_attendee_ratio', round((a->>'cost_per_attendee')::numeric / nullif((b->>'cost_per_attendee')::numeric, 0), 2),
    'show_up_registered_gap_pts', round((a->>'show_up_registered_pct')::numeric - (b->>'show_up_registered_pct')::numeric, 1));
end $$;

-- ---------- 2027 pace vs target and forecast (Simulated inputs from weekly_metrics; curve = 2025 actuals) ----------
create or replace function public.get_pace_vs_target(p_gate text default null, p_as_of date default null) returns jsonb
language plpgsql stable set search_path = public as $$
declare ev public.plan_event; gt public.plan_gates; w public.weekly_metrics; s jsonb; ratio numeric; as_of date; n int; curve numeric;
  goal_b numeric; goal_e numeric; goal_s numeric; run numeric; fc numeric; miss jsonb := '[]'::jsonb; verdict text; pos text; actual_pct numeric;
begin
  select * into ev from public.plan_event limit 1;
  if ev.id is null then return jsonb_build_object('error', 'No 2027 plan loaded', 'missing_data', jsonb_build_array('plan_event is empty')); end if;
  s := public.metrics_summary();
  if s ? 'error' or (s->>'registered')::numeric = 0 then
    return jsonb_build_object('error', '2025 data not imported, so the pace curve and registration-to-attendee ratio are unavailable', 'missing_data', jsonb_build_array('2025 source data'));
  end if;
  ratio := (s->>'attended')::numeric / (s->>'registered')::numeric;     -- 2025 attendees per registrant
  if p_gate is not null then select * into gt from public.plan_gates where code = upper(p_gate); end if;
  as_of := coalesce(p_as_of, gt.gate_date, (select max(week_ending) from public.weekly_metrics));
  if as_of is null then return jsonb_build_object('error', 'No 2027 weekly metrics entered yet', 'missing_data', jsonb_build_array('2027 weekly registration counts')); end if;
  select * into w from public.weekly_metrics where week_ending <= as_of order by week_ending desc limit 1;
  if w.id is null then return jsonb_build_object('error', 'No weekly metrics on or before ' || as_of, 'missing_data', jsonb_build_array('2027 weekly registration counts')); end if;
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
    'basis', '2027 registrations are Simulated demo inputs (weekly_metrics). Curve = share of final 2025 registrants registered before (event start date - N days)' ||
             case when gt.threshold_pct is not null then '; gate ' || gt.code || ' uses the deck threshold of ' || gt.threshold_pct || '%.' else '.' end,
    'as_of', as_of, 'days_before_event', n, 'gate', gt.code, 'data_week', w.week_ending, 'data_source', w.source,
    'registrations_cum', w.registrations_cum, 'curve_pct', curve, 'actual_pct_of_expected_goal', round(actual_pct, 1),
    'gap_pts', round(actual_pct - curve, 1),
    'registration_goals', jsonb_build_object('base', round(goal_b), 'expected', round(goal_e), 'stretch', round(goal_s)),
    'lines_at_this_date', jsonb_build_object('base', round(goal_b * curve / 100), 'expected', round(goal_e * curve / 100), 'stretch', round(goal_s * curve / 100)),
    'position', pos, 'rule_verdict', verdict,
    'attendees_per_registrant_2025', round(ratio, 4),
    'run_rate_forecast', round(run), 'forecast_recovery_assumed', ev.forecast_recovery, 'forecast_attendees', round(fc),
    'targets', jsonb_build_object('base', ev.target_base, 'expected', ev.target_expected, 'stretch', ev.target_stretch),
    'forecast_vs_expected', round(fc - ev.target_expected), 'forecast_vs_base', round(fc - ev.target_base),
    'seat_cap_per_day', ev.seat_cap_per_day,
    'assumptions', jsonb_build_array(
      'Final attendees = registrations ÷ curve share × 2025 attendees-per-registrant (' || round(ratio, 3) || ')',
      'Forecast adds ' || round(ev.forecast_recovery * 100) || '% of the shortfall to the expected target, assuming planned levers recover that share (Assumed, editable on plan_event.forecast_recovery)'),
    'missing_data', miss);
end $$;

-- ---------- gate status ----------
create or replace function public.get_gate_status(p_as_of date default null) returns jsonb
language plpgsql stable set search_path = public as $$
declare ev public.plan_event; s jsonb; ratio numeric; as_of date; out jsonb := '[]'::jsonb; g record; w public.weekly_metrics; act numeric; st text;
begin
  select * into ev from public.plan_event limit 1;
  s := public.metrics_summary();
  if ev.id is null or s ? 'error' or (s->>'registered')::numeric = 0 then return jsonb_build_object('error', 'Plan or 2025 data missing', 'missing_data', jsonb_build_array('plan_event','2025 source data')); end if;
  ratio := (s->>'attended')::numeric / (s->>'registered')::numeric;
  as_of := coalesce(p_as_of, (select max(week_ending) from public.weekly_metrics), current_date);
  for g in select * from public.plan_gates order by sort, gate_date loop
    select * into w from public.weekly_metrics where week_ending <= least(g.gate_date, as_of) order by week_ending desc limit 1;
    act := case when w.id is not null then round(100 * w.registrations_cum / (ev.target_expected / ratio), 1) end;
    st := case when g.gate_date > as_of then 'upcoming'
               when g.threshold_pct is null then 'checkpoint'
               when act is null then 'no_data'
               when act >= g.threshold_pct then 'met' else 'missed' end;
    out := out || jsonb_build_object('code', g.code, 'title', g.title, 'gate_date', g.gate_date, 'criteria', g.criteria,
      'threshold_pct', g.threshold_pct, 'actual_pct', act, 'status', st, 'days_to_gate', g.gate_date - as_of);
  end loop;
  return jsonb_build_object('basis', 'Actual % = registrations ÷ (expected target ÷ 2025 attendees-per-registrant); 2027 inputs are Simulated', 'as_of', as_of, 'gates', out);
end $$;

-- ---------- budget ----------
create or replace function public.get_budget() returns jsonb language plpgsql stable set search_path = public as $$
declare ev public.plan_event; alloc numeric; spent numeric; sp25 jsonb;
begin
  select * into ev from public.plan_event limit 1;
  select coalesce(sum(budget),0) into alloc from public.plan_items;
  select spend_cum into spent from public.weekly_metrics order by week_ending desc limit 1;
  return jsonb_build_object(
    'basis', '2027 lines are Assumed (plan_items); 2027 spend to date is Simulated (weekly_metrics); 2025 spend is Source',
    'budget_2027', ev.marketing_budget, 'allocated', alloc, 'unallocated', ev.marketing_budget - alloc,
    'spent_to_date_2027', spent,
    'reserve', (select coalesce(sum(budget),0) from public.plan_items where kind = 'reserve'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'budget', budget, 'expected_added', expected_added,
        'planned_cost_per_added_attendee', round(budget / nullif(expected_added, 0))) order by sort) from public.plan_items), '[]'::jsonb),
    'spend_2025', public.spend_timing(),
    'spend_2025_by_campaign', (select jsonb_agg(jsonb_build_object('campaign', c.name, 'spend', coalesce(x.s,0)) order by c.campaign_id)
        from public.v_campaigns c left join (select campaign_id, sum(spend) s from public.v_marketing group by 1) x using (campaign_id)));
end $$;

-- ---------- tasks ----------
create or replace function public.list_tasks(p_status text default null, p_assigned_to uuid default null, p_overdue boolean default false) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status, 'priority', t.priority,
    'due_date', t.due_date, 'assignee', pr.email, 'source', t.source, 'overdue', (t.due_date < current_date and t.status <> 'done'))
    order by t.due_date nulls last, t.created_at), '[]'::jsonb)
  from public.tasks t left join public.profiles pr on pr.id = t.assigned_to
  where (p_status is null or t.status = p_status) and (p_assigned_to is null or t.assigned_to = p_assigned_to)
    and (not p_overdue or (t.due_date < current_date and t.status <> 'done'))
$$;

-- ---------- scale / change / stop for a bet ----------
create or replace function public.evaluate_bet(p_bet text, p_value numeric, p_value2 numeric default null) returns jsonb
language plpgsql stable set search_path = public as $$
declare t public.plan_thresholds; v text; txt text;
begin
  select * into t from public.plan_thresholds where lower(bet) = lower(p_bet) or bet ilike p_bet || '%' limit 1;
  if t.bet is null then return jsonb_build_object('error', 'Unknown bet', 'known', (select jsonb_agg(bet) from public.plan_thresholds)); end if;
  if t.metric2 is not null and p_value2 is null then
    return jsonb_build_object('error', 'This bet needs two inputs', 'needs', jsonb_build_array(t.metric, t.metric2)); end if;
  if t.direction = 'higher_better' then
    if t.metric2 is not null then
      v := case when p_value >= t.scale_at and p_value2 < t.scale2_at then 'scale' when p_value < t.stop_at and p_value2 > t.stop2_at then 'stop' else 'change' end;
    else v := case when p_value >= t.scale_at then 'scale' when p_value < t.stop_at then 'stop' else 'change' end; end if;
  else
    v := case when p_value < t.scale_at then 'scale' when p_value > t.stop_at then 'stop' else 'change' end;
  end if;
  txt := case v when 'scale' then t.scale_text when 'stop' then t.stop_text else t.change_text end;
  return jsonb_build_object('basis', 'Assumed thresholds from the 2027 plan (plan_thresholds)', 'bet', t.bet, 'metric', t.metric, 'value', p_value,
    'metric2', t.metric2, 'value2', p_value2, 'checkpoint', t.checkpoint, 'verdict', v, 'action', txt);
end $$;

-- ---------- what-if: move budget between 2027 lines (Simulated) ----------
create or replace function public.simulate_reallocation(p_from text, p_to text, p_amount numeric, p_gate text default null) returns jsonb
language plpgsql stable set search_path = public as $$
declare f public.plan_items; t public.plan_items; planned numeric; obs numeric; pace jsonb; add_e numeric; add_o numeric; notes jsonb := '[]'::jsonb; chan text;
  g3 public.plan_gates; as_of date; ok boolean := true;
begin
  select * into f from public.plan_items where lower(name) = lower(p_from) or name ilike p_from || '%' limit 1;
  select * into t from public.plan_items where lower(name) = lower(p_to) or name ilike p_to || '%' limit 1;
  if f.id is null or t.id is null then return jsonb_build_object('error', 'Unknown budget line', 'known', (select jsonb_agg(name) from public.plan_items)); end if;
  if p_amount is null or p_amount <= 0 then return jsonb_build_object('error', 'Amount must be positive'); end if;
  if p_amount > f.budget then ok := false; notes := notes || to_jsonb('Source line only has ₹' || f.budget || ' available'::text); end if;
  planned := t.budget / nullif(t.expected_added, 0);
  chan := case when t.name ilike 'referral%' then 'referrals' when t.name ilike 'college%' then 'college_partners' end;
  -- cost per attendee 2025 for that channel (spend ÷ unique attendees)
  select round((select sum(spend) from public.v_marketing m join public.v_campaigns c using (campaign_id) where c.channel = chan)
     / nullif((select count(distinct person_id) from public.v_attended a join public.v_campaigns c on c.campaign_id = a.campaign_id where c.channel = chan), 0)) into obs;
  add_e := case when planned is not null then p_amount / planned end;
  add_o := case when obs is not null then p_amount / obs end;
  pace := public.get_pace_vs_target(p_gate, null);
  select * into g3 from public.plan_gates where code = 'G3';
  as_of := (pace->>'as_of')::date;
  if f.kind = 'reserve' and g3.id is not null and as_of is not null and as_of < g3.gate_date then
    notes := notes || to_jsonb('The scale-up reserve is released at ' || g3.code || ' (' || g3.gate_date || ', ≥' || g3.threshold_pct || '% registered). Moving it earlier needs a Manager decision.'::text);
  end if;
  if planned is null then notes := notes || to_jsonb(('No planned attendee yield for ' || t.name || ', so no expected gain can be computed')::text); end if;
  return jsonb_build_object(
    'basis', 'Simulated. Expected gain = amount ÷ the destination line''s planned cost per added attendee; optimistic case uses the 2025 channel cost per attendee',
    'from', f.name, 'to', t.name, 'amount', p_amount, 'feasible', ok,
    'before', jsonb_build_object('from_budget', f.budget, 'to_budget', t.budget),
    'after', jsonb_build_object('from_budget', f.budget - p_amount, 'to_budget', t.budget + p_amount),
    'planned_cost_per_added_attendee', round(planned), 'observed_2025_cost_per_attendee', obs, 'observed_channel', chan,
    'expected_added_attendees', round(add_e), 'optimistic_added_attendees', round(add_o),
    'forecast_before', pace->'forecast_attendees', 'forecast_after', case when pace ? 'forecast_attendees' and add_e is not null then to_jsonb(round((pace->>'forecast_attendees')::numeric + add_e)) end,
    'targets', pace->'targets', 'pace_error', pace->'error', 'notes', notes,
    'assumptions', jsonb_build_array('Referral/partner yield may not scale linearly with spend (diminishing returns not modelled)',
      'Seat cap per day is not binding unless the forecast approaches it'));
end $$;

grant execute on all functions in schema public to authenticated, service_role;
