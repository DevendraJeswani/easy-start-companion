-- Metric layer: views over the raw src_* jsonb and the functions every page and the copilot read.
-- Definitions (decided with the product owner, shown in the UI as "basis"):
--  * People counts are EXTERNAL people only, except `confirmed` which counts all registrations
--    whose latest status before event start is 'confirmed' (2,540 in 2025; external-only = 2,500).
--  * Attendance = distinct external people with an admitted + verified check-in (repeat event IDs counted once).
--  * Headline show-up = confirmed people who attended ÷ confirmed (not total attended ÷ confirmed).
--  * Pace "T-N" = share of final registrants who registered BEFORE (event start date - N days).
--  * Timestamps are naive IST text in the source; "date" means the IST calendar day.

create or replace view public.v_event with (security_invoker = true) as
select
  data->>'event_name' as event_name,
  public.safe_ts(data->>'event_starts_at') as starts_at,
  public.safe_ts(data->>'event_ends_at') as ends_at,
  public.safe_ts(data->>'event_starts_at')::date as start_date,
  public.safe_ts(data->>'event_ends_at')::date as end_date,
  public.safe_date(data->>'history_start') as history_start,
  public.safe_date(data->>'history_end') as history_end
from public.src_event order by row_num limit 1;

create or replace view public.v_targets with (security_invoker = true) as
select public.safe_ts(data->>'effective_at') as effective_at,
  public.safe_num(data->>'registration_goal') as registration_goal,
  public.safe_num(data->>'identified_external_people_goal') as identified_goal,
  public.safe_num(data->>'unique_external_visitors_goal') as visitors_goal,
  public.safe_num(data->>'marketing_budget_inr') as marketing_budget,
  data->>'target_version' as target_version
from public.src_targets;

create or replace view public.v_campaigns with (security_invoker = true) as
select distinct on (data->>'campaign_id')
  data->>'campaign_id' as campaign_id, data->>'campaign_name' as name, data->>'channel' as channel,
  data->>'owner_id' as owner_id, data->>'owner_name' as owner_name,
  public.safe_ts(data->>'planned_start_at') as planned_start, public.safe_ts(data->>'planned_end_at') as planned_end
from public.src_campaigns order by data->>'campaign_id', row_num;

-- repeated activity_id rows are import copies: count once
create or replace view public.v_marketing with (security_invoker = true) as
select distinct on (data->>'activity_id')
  data->>'campaign_id' as campaign_id, public.safe_date(data->>'activity_date') as d,
  public.safe_num(data->>'impressions') as impressions, public.safe_num(data->>'clicks') as clicks,
  public.safe_num(data->>'reported_reach') as reach, public.safe_num(data->>'landing_page_sessions') as sessions,
  public.safe_num(data->>'registration_starts') as reg_starts, public.safe_num(data->>'marketing_spend_inr') as spend
from public.src_daily_marketing order by data->>'activity_id', row_num;

create or replace view public.v_people with (security_invoker = true) as
select distinct on (data->>'person_id')
  data->>'person_id' as person_id, data->>'person_type' as person_type,
  public.safe_ts(data->>'first_seen_at') as first_seen_at, nullif(data->>'first_campaign_id','') as campaign_id,
  data->>'first_touch_source' as first_touch_source
from public.src_people order by data->>'person_id', row_num;

create or replace view public.v_engagement with (security_invoker = true) as
select distinct on (data->>'interaction_id')
  data->>'person_id' as person_id, nullif(data->>'campaign_id','') as campaign_id, data->>'event_type' as event_type,
  public.safe_ts(data->>'occurred_at') as occurred_at
from public.src_engagement order by data->>'interaction_id', row_num;

create or replace view public.v_registrations with (security_invoker = true) as
select distinct on (data->>'registration_id')
  data->>'registration_id' as registration_id, data->>'person_id' as person_id, nullif(data->>'campaign_id','') as campaign_id,
  public.safe_ts(data->>'registered_at') as registered_at, public.safe_ts(data->>'registered_at')::date as reg_date
from public.src_registrations order by data->>'registration_id', row_num;

create or replace view public.v_reg_history with (security_invoker = true) as
select distinct on (data->>'history_id')
  data->>'history_id' as history_id, data->>'registration_id' as registration_id, data->>'person_id' as person_id,
  data->>'status' as status, public.safe_ts(data->>'effective_at') as effective_at
from public.src_registration_history order by data->>'history_id', row_num;

-- latest status version per registration as of event start
create or replace view public.v_reg_latest_status with (security_invoker = true) as
select distinct on (h.registration_id) h.registration_id, h.status
from public.v_reg_history h, public.v_event e
where h.effective_at <= e.starts_at
order by h.registration_id, h.effective_at desc, h.history_id desc;

-- verified admissions of external people, one row per admission event
create or replace view public.v_attended with (security_invoker = true) as
select distinct on (c.data->>'event_id')
  c.data->>'person_id' as person_id, nullif(c.data->>'registration_id','') as registration_id,
  nullif(c.data->>'campaign_id','') as campaign_id,
  public.safe_ts(c.data->>'occurred_at') as occurred_at,
  (public.safe_ts(c.data->>'occurred_at')::date - e.start_date + 1) as day
from public.src_checkins c
join public.v_people p on p.person_id = c.data->>'person_id' and p.person_type = 'external'
cross join public.v_event e
where c.data->>'result' = 'admitted' and c.data->>'verification' = 'verified'
order by c.data->>'event_id', c.row_num;

-- ---------- target_on: latest dated target version at a moment ----------
create or replace function public.target_on(p_field text, p_at timestamp default null) returns numeric
language sql stable set search_path = public as $$
  select case p_field
    when 'registration_goal' then t.registration_goal when 'identified_goal' then t.identified_goal
    when 'visitors_goal' then t.visitors_goal when 'marketing_budget' then t.marketing_budget end
  from public.v_targets t
  where p_at is null or t.effective_at <= p_at
  order by t.effective_at desc limit 1
$$;

-- ---------- metrics_summary ----------
-- p_to = end of that IST day (null = everything). p_from only narrows reach/spend. p_campaign narrows every count.
create or replace function public.metrics_summary(p_campaign text default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  ev record; cut timestamp; r jsonb;
  v_reach numeric; v_spend numeric; v_ident int; v_reg int; v_conf int; v_conf_ext int; v_att int; v_d1 int; v_d2 int; v_both int;
  v_conf_att int; v_walk int;
begin
  select * into ev from public.v_event;
  if ev.starts_at is null then return jsonb_build_object('error', 'No event data loaded'); end if;
  cut := case when p_to is null then 'infinity'::timestamp else (p_to + 1)::timestamp end;

  select coalesce(sum(reach),0), coalesce(sum(spend),0) into v_reach, v_spend from public.v_marketing
   where (p_campaign is null or campaign_id = p_campaign) and (p_from is null or d >= p_from) and (p_to is null or d <= p_to);

  select count(*) into v_ident from public.v_people
   where person_type = 'external' and (p_to is null or first_seen_at < cut) and (p_campaign is null or campaign_id = p_campaign);

  select count(distinct g.person_id) into v_reg from public.v_registrations g join public.v_people p on p.person_id = g.person_id and p.person_type = 'external'
   where (p_to is null or g.registered_at < cut) and (p_campaign is null or g.campaign_id = p_campaign);

  -- status as of min(end of day, event start): latest version per registration
  with st as (
    select distinct on (h.registration_id) h.registration_id, h.status
    from public.v_reg_history h where h.effective_at < cut and h.effective_at <= ev.starts_at
    order by h.registration_id, h.effective_at desc, h.history_id desc)
  select count(*) filter (where true),
         count(*) filter (where p.person_type = 'external')
    into v_conf, v_conf_ext
  from st join public.v_registrations g on g.registration_id = st.registration_id
  join public.v_people p on p.person_id = g.person_id
  where st.status = 'confirmed' and (p_campaign is null or g.campaign_id = p_campaign);

  select count(distinct person_id), count(distinct person_id) filter (where day = 1), count(distinct person_id) filter (where day = 2)
    into v_att, v_d1, v_d2 from public.v_attended
   where (p_to is null or occurred_at < cut) and (p_campaign is null or campaign_id = p_campaign);

  select count(*) into v_both from (select person_id from public.v_attended
    where (p_to is null or occurred_at < cut) and (p_campaign is null or campaign_id = p_campaign)
    group by person_id having count(distinct day) filter (where day in (1,2)) = 2) b;

  with st as (
    select distinct on (h.registration_id) h.registration_id, h.status
    from public.v_reg_history h where h.effective_at < cut and h.effective_at <= ev.starts_at
    order by h.registration_id, h.effective_at desc, h.history_id desc)
  select count(distinct a.person_id) into v_conf_att
  from (select distinct person_id from public.v_attended where (p_to is null or occurred_at < cut)) a
  join public.v_registrations g on g.person_id = a.person_id
  join st on st.registration_id = g.registration_id and st.status = 'confirmed'
  where (p_campaign is null or g.campaign_id = p_campaign);

  select count(distinct a.person_id) into v_walk from public.v_attended a
   where (p_to is null or a.occurred_at < cut) and (p_campaign is null or a.campaign_id = p_campaign)
     and not exists (select 1 from public.v_registrations g where g.person_id = a.person_id);

  r := jsonb_build_object(
    'reach', v_reach, 'spend', v_spend, 'identified', v_ident, 'registered', v_reg,
    'confirmed', v_conf, 'confirmed_external', v_conf_ext, 'confirmed_attended', v_conf_att,
    'attended', v_att, 'day1', v_d1, 'day2', v_d2, 'both_days', v_both, 'walk_ins', v_walk,
    'budget', public.target_on('marketing_budget', case when p_to is null then null else cut end),
    'target_attendees', public.target_on('visitors_goal', case when p_to is null then null else cut end),
    'target_registrations', public.target_on('registration_goal', case when p_to is null then null else cut end),
    'target_identified', public.target_on('identified_goal', case when p_to is null then null else cut end),
    'event_name', ev.event_name, 'event_start', ev.starts_at, 'event_end', ev.ends_at,
    'history_start', ev.history_start, 'history_end', ev.history_end);
  return r;
end $$;

-- ---------- registration_pace: share of final registrants registered BEFORE (event start date - N days) ----------
create or replace function public.registration_pace()
returns table(days_before int, cumulative int, pct numeric) language sql stable set search_path = public as $$
  with ev as (select start_date from public.v_event),
  firstreg as (
    select g.person_id, min(g.reg_date) as d from public.v_registrations g
    join public.v_people p on p.person_id = g.person_id and p.person_type = 'external' group by g.person_id),
  tot as (select count(*)::numeric n from firstreg)
  select n.n::int, (select count(*) from firstreg f, ev where f.d < ev.start_date - n.n)::int,
         round(100 * (select count(*) from firstreg f, ev where f.d < ev.start_date - n.n) / nullif((select n from tot), 0), 1)
  from generate_series(0, 120) as n(n) order by n.n desc
$$;

-- ---------- metrics_daily: daily (not cumulative) counts, optional campaign filter ----------
create or replace function public.metrics_daily(p_campaign text default null)
returns table(d date, reach numeric, spend numeric, identified int, registrations int, attended int)
language sql stable set search_path = public as $$
  with days as (
    select generate_series(
      (select least(history_start, (select min(d) from public.v_marketing)) from public.v_event),
      (select history_end from public.v_event), interval '1 day')::date as d),
  m as (select d, sum(reach) reach, sum(spend) spend from public.v_marketing where p_campaign is null or campaign_id = p_campaign group by d),
  i as (select first_seen_at::date d, count(*) c from public.v_people where person_type = 'external' and (p_campaign is null or campaign_id = p_campaign) group by 1),
  r as (select d, count(*) c from (select g.person_id, min(g.reg_date) d from public.v_registrations g
         join public.v_people p on p.person_id = g.person_id and p.person_type = 'external'
         where p_campaign is null or g.campaign_id = p_campaign group by g.person_id) x group by d),
  a as (select occurred_at::date d, count(distinct person_id) c from public.v_attended where p_campaign is null or campaign_id = p_campaign group by 1)
  select days.d, coalesce(m.reach,0), coalesce(m.spend,0), coalesce(i.c,0)::int, coalesce(r.c,0)::int, coalesce(a.c,0)::int
  from days left join m using (d) left join i using (d) left join r using (d) left join a using (d) order by days.d
$$;

-- ---------- plan_summary (2027, Assumed) ----------
create or replace function public.plan_summary() returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'event', (select to_jsonb(e) - 'id' - 'updated_at' from public.plan_event e limit 1),
    'allocated', coalesce((select sum(budget) from public.plan_items), 0),
    'bets_budget', coalesce((select sum(budget) from public.plan_items where kind = 'bet'), 0),
    'expected_added', coalesce((select sum(expected_added) from public.plan_items where kind = 'bet'), 0),
    'gross_added', coalesce((select sum(expected_added) from public.plan_items where kind = 'bet' and expected_added > 0), 0),
    'bets', (select count(*) from public.plan_items where kind = 'bet'))
$$;

grant execute on all functions in schema public to authenticated, service_role;
