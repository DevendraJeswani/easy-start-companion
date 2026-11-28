
drop function if exists public.metrics_summary(text,date,date);
drop function if exists public.metrics_daily(text);
drop function if exists public.registration_pace();
drop function if exists public.target_on(text,date);
drop view if exists public.v_attended, public.v_checkins, public.v_reg_latest_status, public.v_registrations, public.v_people, public.v_campaigns, public.v_marketing, public.v_event;

create or replace function public.safe_ts(t text) returns timestamp language plpgsql immutable as $$
begin
  if t is null or btrim(t) = '' then return null; end if;
  return left(replace(btrim(t),'T',' '), 19)::timestamp;
exception when others then return null;
end $$;

create view public.v_event with (security_invoker = on) as
select data->>'event_name' as event_name,
       public.safe_ts(data->>'event_starts_at') as starts_at,
       public.safe_ts(data->>'event_ends_at') as ends_at,
       public.safe_ts(data->>'event_starts_at')::date as start_date,
       public.safe_ts(data->>'event_ends_at')::date as end_date,
       public.safe_ts(data->>'history_start')::date as history_start,
       public.safe_ts(data->>'history_end')::date as history_end
from public.src_event order by row_num limit 1;

create view public.v_campaigns with (security_invoker = on) as
select distinct on (data->>'campaign_id')
       data->>'campaign_id' as campaign_id, data->>'campaign_name' as name, data->>'channel' as channel,
       data->>'owner_id' as owner_id, data->>'owner_name' as owner_name,
       public.safe_ts(data->>'planned_start_at')::date as planned_start, public.safe_ts(data->>'planned_end_at')::date as planned_end
from public.src_campaigns order by data->>'campaign_id', row_num;

-- one row per activity_id (import-retry copies count once)
create view public.v_marketing with (security_invoker = on) as
select distinct on (coalesce(data->>'activity_id', id::text))
       public.safe_ts(data->>'activity_date')::date as d, data->>'campaign_id' as campaign_id,
       coalesce(public.safe_num(data->>'marketing_spend_inr'),0) as spend,
       coalesce(public.safe_num(data->>'reported_reach'),0) as reach,
       coalesce(public.safe_num(data->>'impressions'),0) as impressions,
       coalesce(public.safe_num(data->>'clicks'),0) as clicks
from public.src_daily_marketing order by coalesce(data->>'activity_id', id::text), row_num;

create view public.v_people with (security_invoker = on) as
select distinct on (data->>'person_id')
       data->>'person_id' as person_id, lower(coalesce(data->>'person_type','')) as person_type,
       nullif(data->>'first_campaign_id','') as campaign_id, public.safe_ts(data->>'first_seen_at') as first_seen_at
from public.src_people order by data->>'person_id', row_num;

-- registrations of external people
create view public.v_registrations with (security_invoker = on) as
select distinct on (r.data->>'registration_id')
       r.data->>'registration_id' as registration_id, r.data->>'person_id' as person_id,
       nullif(r.data->>'campaign_id','') as campaign_id, public.safe_ts(r.data->>'registered_at') as registered_at,
       public.safe_ts(r.data->>'registered_at')::date as reg_date
from public.src_registrations r
join public.v_people p on p.person_id = r.data->>'person_id' and p.person_type = 'external'
where coalesce(r.data->>'registration_id','') <> ''
order by r.data->>'registration_id', r.row_num;

-- latest status version per registration before event start (history_id copies count once)
create view public.v_reg_latest_status with (security_invoker = on) as
select distinct on (registration_id) registration_id, status from (
  select distinct on (coalesce(data->>'history_id', id::text))
         data->>'registration_id' as registration_id, lower(data->>'status') as status,
         public.safe_ts(data->>'effective_at') as at, data->>'history_id' as hid
  from public.src_registration_history order by coalesce(data->>'history_id', id::text), row_num
) s
where (select starts_at from public.v_event) is null or at < (select starts_at from public.v_event)
order by registration_id, at desc nulls last, hid desc;

-- verified admissions of external people (event_id copies count once)
create view public.v_attended with (security_invoker = on) as
select distinct on (c.data->>'event_id')
       c.data->>'person_id' as person_id, c.data->>'registration_id' as registration_id,
       coalesce(nullif(c.data->>'campaign_id',''), p.campaign_id) as campaign_id,
       (public.safe_ts(c.data->>'occurred_at')::date - (select start_date from public.v_event)) + 1 as day
from public.src_checkins c
join public.v_people p on p.person_id = c.data->>'person_id' and p.person_type = 'external'
where lower(c.data->>'result') = 'admitted' and lower(c.data->>'verification') = 'verified'
order by c.data->>'event_id', c.row_num;

create view public.v_engagement with (security_invoker = on) as
select distinct on (coalesce(data->>'interaction_id', id::text))
       data->>'person_id' as person_id, nullif(data->>'campaign_id','') as campaign_id,
       data->>'event_type' as event_type, public.safe_ts(data->>'occurred_at') as occurred_at
from public.src_engagement order by coalesce(data->>'interaction_id', id::text), row_num;

-- target version effective at a timestamp; p_field is a Targets column
create function public.target_on(p_field text, p_at timestamp default null)
returns numeric language sql stable security invoker set search_path = public as $$
select public.safe_num(data->>p_field) from public.src_targets
where p_at is null or public.safe_ts(data->>'effective_at') <= p_at
order by public.safe_ts(data->>'effective_at') desc nulls last, row_num desc limit 1
$$;

create function public.metrics_summary(p_campaign text default null, p_from date default null, p_to date default null)
returns jsonb language sql stable security invoker set search_path = public as $$
with m as (
  select coalesce(sum(reach),0) reach, coalesce(sum(spend),0) spend from v_marketing
  where (p_campaign is null or campaign_id = p_campaign) and (p_from is null or d >= p_from) and (p_to is null or d <= p_to)
), regs as (
  select * from v_registrations
  where (p_campaign is null or campaign_id = p_campaign) and (p_from is null or reg_date >= p_from) and (p_to is null or reg_date <= p_to)
), ident as (
  select count(*) n from v_people where person_type = 'external' and (p_campaign is null or campaign_id = p_campaign)
    and (p_from is null or first_seen_at::date >= p_from) and (p_to is null or first_seen_at::date <= p_to)
), att as (
  select a.* from v_attended a
  where (p_campaign is null or a.campaign_id = p_campaign)
    and ((p_from is null and p_to is null) or a.registration_id in (select registration_id from regs))
)
select jsonb_build_object(
  'reach', (select reach from m), 'spend', (select spend from m), 'identified', (select n from ident),
  'registered', (select count(distinct person_id) from regs),
  'confirmed', (select count(*) from regs r join v_reg_latest_status s using (registration_id) where s.status = 'confirmed'),
  'attended', (select count(distinct person_id) from att),
  'day1', (select count(distinct person_id) from att where day = 1),
  'day2', (select count(distinct person_id) from att where day = 2),
  'both_days', (select count(*) from (select person_id from att where day in (1,2) group by person_id having count(distinct day) = 2) b),
  'budget', public.target_on('marketing_budget_inr', (select starts_at from v_event)),
  'target_attendees', public.target_on('unique_external_visitors_goal', (select starts_at from v_event)),
  'target_registrations', public.target_on('registration_goal', (select starts_at from v_event)),
  'target_identified', public.target_on('identified_external_people_goal', (select starts_at from v_event)),
  'event_name', (select event_name from v_event),
  'event_start', (select start_date from v_event), 'event_end', (select end_date from v_event),
  'history_start', (select history_start from v_event), 'history_end', (select history_end from v_event)
)
$$;

create function public.metrics_daily(p_campaign text default null)
returns table(d date, reach numeric, spend numeric, identified bigint, registrations bigint, attended bigint)
language sql stable security invoker set search_path = public as $$
with days as (select generate_series((select history_start from v_event), (select history_end from v_event), interval '1 day')::date d)
select days.d,
  coalesce((select sum(m.reach) from v_marketing m where m.d = days.d and (p_campaign is null or m.campaign_id = p_campaign)),0),
  coalesce((select sum(m.spend) from v_marketing m where m.d = days.d and (p_campaign is null or m.campaign_id = p_campaign)),0),
  (select count(*) from v_people p where p.person_type='external' and p.first_seen_at::date = days.d and (p_campaign is null or p.campaign_id = p_campaign)),
  (select count(distinct r.person_id) from v_registrations r where r.reg_date = days.d and (p_campaign is null or r.campaign_id = p_campaign)),
  (select count(distinct a.person_id) from v_attended a where (select start_date from v_event) + a.day - 1 = days.d and (p_campaign is null or a.campaign_id = p_campaign))
from days order by days.d
$$;

create function public.registration_pace()
returns table(days_before int, cumulative bigint, pct numeric)
language sql stable security invoker set search_path = public as $$
with ev as (select start_date from v_event),
r as (select (ev.start_date - reg_date) as db from v_registrations, ev where reg_date is not null),
g as (select db, count(*) n from r group by db)
select db::int, (sum(n) over (order by db desc))::bigint, round(100 * sum(n) over (order by db desc) / nullif((select count(*) from r),0), 2)
from g order by db desc
$$;

grant select on public.v_event, public.v_campaigns, public.v_marketing, public.v_people, public.v_registrations, public.v_reg_latest_status, public.v_attended, public.v_engagement to authenticated;
grant execute on function public.metrics_summary(text,date,date), public.metrics_daily(text), public.registration_pace(), public.target_on(text,timestamp) to authenticated;

update public.data_check_expectations set tolerance_pct = 0.5 where metric in ('reach','spend');
