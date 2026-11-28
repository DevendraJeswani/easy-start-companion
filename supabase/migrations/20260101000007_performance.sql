-- Performance: v_attended joined a de-duplicating view (slow on hosted Postgres) and metrics_summary scanned it six times.

create index if not exists src_people_pid on public.src_people ((data->>'person_id'));
create index if not exists src_checkins_pid on public.src_checkins ((data->>'person_id'));
create index if not exists src_checkins_eid on public.src_checkins ((data->>'event_id'));
create index if not exists src_registrations_pid on public.src_registrations ((data->>'person_id'));
create index if not exists src_registrations_rid on public.src_registrations ((data->>'registration_id'));
create index if not exists src_reghist_rid on public.src_registration_history ((data->>'registration_id'));
create index if not exists src_engagement_pid on public.src_engagement ((data->>'person_id'));

create or replace view public.v_attended with (security_invoker = true) as
select distinct on (c.data->>'event_id')
  c.data->>'person_id' as person_id, nullif(c.data->>'registration_id','') as registration_id,
  nullif(c.data->>'campaign_id','') as campaign_id,
  public.safe_ts(c.data->>'occurred_at') as occurred_at,
  (public.safe_ts(c.data->>'occurred_at')::date - e.start_date + 1) as day
from public.src_checkins c cross join public.v_event e
where c.data->>'result' = 'admitted' and c.data->>'verification' = 'verified'
  and (c.data->>'person_id') in (select p.data->>'person_id' from public.src_people p where p.data->>'person_type' = 'external')
order by c.data->>'event_id', c.row_num;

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

  with st as materialized (
    select distinct on (h.registration_id) h.registration_id, h.status
    from public.v_reg_history h where h.effective_at < cut and h.effective_at <= ev.starts_at
    order by h.registration_id, h.effective_at desc, h.history_id desc),
  conf as materialized (
    select g.person_id, g.campaign_id, p.person_type from st
    join public.v_registrations g on g.registration_id = st.registration_id
    join public.v_people p on p.person_id = g.person_id
    where st.status = 'confirmed' and (p_campaign is null or g.campaign_id = p_campaign)),
  att as materialized (
    select person_id, campaign_id, day from public.v_attended
    where (p_to is null or occurred_at < cut) and (p_campaign is null or campaign_id = p_campaign)),
  attp as materialized (select person_id, count(distinct day) filter (where day in (1,2)) nd from att group by person_id)
  select
    (select count(*) from conf), (select count(*) from conf where person_type = 'external'),
    (select count(*) from attp),
    (select count(distinct person_id) from att where day = 1), (select count(distinct person_id) from att where day = 2),
    (select count(*) from attp where nd = 2),
    (select count(*) from attp where person_id in (select person_id from conf)),
    (select count(*) from attp where person_id not in (select person_id from public.v_registrations))
  into v_conf, v_conf_ext, v_att, v_d1, v_d2, v_both, v_conf_att, v_walk;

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
