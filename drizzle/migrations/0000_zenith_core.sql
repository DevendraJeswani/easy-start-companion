
create type public.app_role as enum ('admin','manager','member');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_editor(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('admin','manager'))
$$;

create policy "read own roles" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "admins manage roles" on public.user_roles for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- helpers
create or replace function public.safe_num(t text) returns numeric language plpgsql immutable as $$
begin
  if t is null or btrim(t) = '' then return null; end if;
  return replace(replace(btrim(t), ',', ''), '₹', '')::numeric;
exception when others then return null;
end $$;
create or replace function public.safe_date(t text) returns date language plpgsql immutable as $$
begin
  if t is null or btrim(t) = '' then return null; end if;
  return left(btrim(t), 10)::date;
exception when others then return null;
end $$;

-- change log
create table public.change_log (
  id bigserial primary key,
  table_name text not null,
  row_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now()
);
grant select on public.change_log to authenticated;
grant all on public.change_log to service_role;
alter table public.change_log enable row level security;
create policy "everyone reads log" on public.change_log for select to authenticated using (true);

create or replace function public.log_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('zenith.bulk', true) = 'on' then return coalesce(new, old); end if;
  insert into public.change_log(table_name,row_id,action,old_data,new_data)
  values (tg_table_name, coalesce(new.id, old.id)::text, tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

-- datasets
create table public.datasets (
  id text primary key,
  label text not null,
  kind text not null,
  imported_at timestamptz
);
grant select on public.datasets to authenticated;
grant all on public.datasets to service_role;
grant insert, update on public.datasets to authenticated;
alter table public.datasets enable row level security;
create policy "read datasets" on public.datasets for select to authenticated using (true);
create policy "admin writes datasets" on public.datasets for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
insert into public.datasets(id,label,kind) values
 ('2025','CampusFest 2025 – source data (historical)','source'),
 ('2027','ZENITH ''27 plan – assumptions/simulated','assumed');

-- source sheet tables
do $$
declare t text;
begin
  foreach t in array array['src_event','src_targets','src_campaigns','src_daily_marketing','src_people','src_engagement','src_registrations','src_registration_history','src_checkins','src_readme','src_field_guide'] loop
    execute format('create table public.%I (id bigserial primary key, row_num int not null, data jsonb not null, updated_at timestamptz not null default now())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant usage, select on sequence public.%I to authenticated', t || '_id_seq');
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "read" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated with check (public.has_role(auth.uid(),''admin''))', t);
    execute format('create policy "admin update" on public.%I for update to authenticated using (public.has_role(auth.uid(),''admin'')) with check (public.has_role(auth.uid(),''admin''))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using (public.has_role(auth.uid(),''admin''))', t);
    execute format('create trigger log_%s after insert or update or delete on public.%I for each row execute function public.log_change()', t, t);
  end loop;
end $$;

-- bulk import helpers (admin only; skips per-row logging)
create or replace function public.import_rows(p_table text, p_rows jsonb, p_offset int)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Only admins can import data'; end if;
  if p_table not in ('src_event','src_targets','src_campaigns','src_daily_marketing','src_people','src_engagement','src_registrations','src_registration_history','src_checkins','src_readme','src_field_guide') then
    raise exception 'Unknown table %', p_table; end if;
  perform set_config('zenith.bulk','on', true);
  execute format('insert into public.%I(row_num, data) select p_offset + ord::int, value from jsonb_array_elements($1) with ordinality as x(value, ord)', p_table) using p_rows;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.reset_source_data()
returns void language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Only admins can reset data'; end if;
  foreach t in array array['src_event','src_targets','src_campaigns','src_daily_marketing','src_people','src_engagement','src_registrations','src_registration_history','src_checkins','src_readme','src_field_guide'] loop
    execute format('delete from public.%I', t);
  end loop;
  insert into public.change_log(table_name, action) values ('all source tables','RESET');
  update public.datasets set imported_at = null where id = '2025';
end $$;

-- data-check expectations
create table public.data_check_expectations (
  metric text primary key,
  label text not null,
  expected numeric not null,
  tolerance_pct numeric not null default 0,
  sort int not null default 0
);
grant select on public.data_check_expectations to authenticated;
grant all on public.data_check_expectations to service_role;
alter table public.data_check_expectations enable row level security;
create policy "read" on public.data_check_expectations for select to authenticated using (true);
insert into public.data_check_expectations values
 ('reach','Reach',666000,1.5,1),('identified','Identified people',3625,0,2),('registered','Registered',2800,0,3),
 ('confirmed','Confirmed',2540,0,4),('attended','Attended',2050,0,5),('day1','Day 1 attended',1430,0,6),
 ('day2','Day 2 attended',1345,0,7),('spend','Marketing spend (₹)',274000,1.5,8);

-- normalized views over source sheets
create or replace view public.v_event with (security_invoker = on) as
select coalesce(public.safe_date(data->>'start_date'), public.safe_date(data->>'event_start_date'), public.safe_date(data->>'event_start')) as start_date,
       coalesce(public.safe_date(data->>'end_date'), public.safe_date(data->>'event_end_date'), public.safe_date(data->>'event_end')) as end_date,
       coalesce(data->>'event_name', data->>'name') as event_name,
       data
from public.src_event order by row_num limit 1;

create or replace view public.v_marketing with (security_invoker = on) as
select coalesce(public.safe_date(data->>'date'), public.safe_date(data->>'day')) as d,
       data->>'campaign_id' as campaign_id,
       coalesce(public.safe_num(data->>'spend'), public.safe_num(data->>'spend_inr'), public.safe_num(data->>'marketing_spend'), 0) as spend,
       coalesce(public.safe_num(data->>'reported_reach'), public.safe_num(data->>'reach'), 0) as reach
from public.src_daily_marketing;

create or replace view public.v_campaigns with (security_invoker = on) as
select data->>'campaign_id' as campaign_id,
       coalesce(data->>'campaign_name', data->>'name', data->>'campaign_id') as name,
       coalesce(data->>'channel', data->>'campaign_type') as channel,
       data->>'owner_id' as owner_id,
       coalesce(data->>'owner_name', data->>'owner') as owner_name,
       coalesce(public.safe_num(data->>'budget'), public.safe_num(data->>'planned_budget'), public.safe_num(data->>'budget_inr'), 0) as budget,
       coalesce(public.safe_num(data->>'target_registrations'), public.safe_num(data->>'planned_registrations')) as planned_registrations,
       coalesce(data->>'status','') as status
from public.src_campaigns;

create or replace view public.v_people with (security_invoker = on) as
select data->>'person_id' as person_id,
       coalesce(data->>'campaign_id', data->>'source_campaign_id', data->>'first_campaign_id') as campaign_id,
       lower(coalesce(data->>'person_type', data->>'audience_type', data->>'type', 'external')) as person_type
from public.src_people;

create or replace view public.v_registrations with (security_invoker = on) as
select data->>'registration_id' as registration_id,
       data->>'person_id' as person_id,
       coalesce(data->>'campaign_id', data->>'source_campaign_id') as campaign_id,
       coalesce(public.safe_date(data->>'registered_at'), public.safe_date(data->>'registration_date'), public.safe_date(data->>'created_at')) as reg_date
from public.src_registrations;

create or replace view public.v_reg_latest_status with (security_invoker = on) as
select distinct on (registration_id) registration_id, status from (
  select h.data->>'registration_id' as registration_id,
         lower(coalesce(h.data->>'status', h.data->>'new_status')) as status,
         coalesce(h.data->>'changed_at', h.data->>'status_at', h.data->>'date') as at_text,
         h.row_num
  from public.src_registration_history h
) s
where (select start_date from public.v_event) is null
   or public.safe_date(at_text) is null
   or public.safe_date(at_text) < (select start_date from public.v_event)
order by registration_id, at_text desc nulls last, row_num desc;

create or replace view public.v_checkins with (security_invoker = on) as
select c.data->>'person_id' as person_id,
       c.data->>'registration_id' as registration_id,
       lower(coalesce(c.data->>'status', c.data->>'scan_result', c.data->>'checkin_status', c.data->>'result')) as status,
       coalesce(
         nullif(regexp_replace(coalesce(c.data->>'event_day', c.data->>'day', ''), '\D', '', 'g'), '')::int,
         (public.safe_date(coalesce(c.data->>'checkin_date', c.data->>'scanned_at', c.data->>'checkin_at')) - (select start_date from public.v_event)) + 1
       ) as day
from public.src_checkins c;

create or replace view public.v_attended with (security_invoker = on) as
select coalesce(c.person_id, r.person_id) as person_id, c.day,
       coalesce(r.campaign_id, p.campaign_id) as campaign_id
from public.v_checkins c
left join public.v_registrations r on r.registration_id = c.registration_id
left join public.v_people p on p.person_id = coalesce(c.person_id, r.person_id)
where c.status = 'admitted';

-- METRIC LAYER: every KPI comes from here
create or replace function public.metrics_summary(p_campaign text default null, p_from date default null, p_to date default null)
returns jsonb language sql stable security invoker set search_path = public as $$
with m as (
  select coalesce(sum(reach),0) reach, coalesce(sum(spend),0) spend from v_marketing
  where (p_campaign is null or campaign_id = p_campaign) and (p_from is null or d >= p_from) and (p_to is null or d <= p_to)
), regs as (
  select * from v_registrations
  where (p_campaign is null or campaign_id = p_campaign) and (p_from is null or reg_date >= p_from) and (p_to is null or reg_date <= p_to)
), ident as (
  select count(distinct person_id) n from v_people where person_type <> 'internal' and (p_campaign is null or campaign_id = p_campaign)
), conf as (
  select count(distinct r.registration_id) n from regs r join v_reg_latest_status s using (registration_id) where s.status = 'confirmed'
), att as (
  select a.* from v_attended a
  where (p_campaign is null or a.campaign_id = p_campaign)
    and (p_from is null and p_to is null or a.person_id in (select person_id from regs))
)
select jsonb_build_object(
  'reach', (select reach from m),
  'spend', (select spend from m),
  'identified', (select n from ident),
  'registered', (select count(distinct registration_id) from regs),
  'confirmed', (select n from conf),
  'attended', (select count(distinct person_id) from att),
  'day1', (select count(distinct person_id) from att where day = 1),
  'day2', (select count(distinct person_id) from att where day = 2),
  'both_days', (select count(*) from (select person_id from att where day in (1,2) group by person_id having count(distinct day) = 2) b),
  'budget', (select coalesce(sum(budget),0) from v_campaigns where p_campaign is null or campaign_id = p_campaign),
  'event_start', (select start_date from v_event),
  'event_end', (select end_date from v_event)
)
$$;

create or replace function public.metrics_daily(p_campaign text default null)
returns table(d date, reach numeric, spend numeric, registrations bigint, attended bigint)
language sql stable security invoker set search_path = public as $$
with days as (
  select d from v_marketing where d is not null and (p_campaign is null or campaign_id = p_campaign)
  union select reg_date from v_registrations where reg_date is not null and (p_campaign is null or campaign_id = p_campaign)
)
select days.d,
  coalesce((select sum(m.reach) from v_marketing m where m.d = days.d and (p_campaign is null or m.campaign_id = p_campaign)),0),
  coalesce((select sum(m.spend) from v_marketing m where m.d = days.d and (p_campaign is null or m.campaign_id = p_campaign)),0),
  (select count(distinct r.registration_id) from v_registrations r where r.reg_date = days.d and (p_campaign is null or r.campaign_id = p_campaign)),
  (select count(distinct a.person_id) from v_attended a join v_registrations r on r.person_id = a.person_id where r.reg_date = days.d and (p_campaign is null or a.campaign_id = p_campaign))
from (select distinct d from days) days order by days.d
$$;

-- registration pace: cumulative share of final registrations by days before the event
create or replace function public.registration_pace()
returns table(days_before int, cumulative bigint, pct numeric)
language sql stable security invoker set search_path = public as $$
with ev as (select start_date from v_event),
r as (select (ev.start_date - reg_date) as db from v_registrations, ev where reg_date is not null),
tot as (select count(*)::numeric t from r),
g as (select db, count(*) n from r group by db)
select db::int, sum(n) over (order by db desc)::bigint, round(100 * sum(n) over (order by db desc) / nullif((select t from tot),0), 2)
from g order by db desc
$$;

-- target effective on a date
create or replace function public.target_on(p_metric text, p_date date)
returns numeric language sql stable security invoker set search_path = public as $$
select coalesce(public.safe_num(data->>'target_value'), public.safe_num(data->>'value'), public.safe_num(data->>'target'))
from public.src_targets
where lower(coalesce(data->>'metric', data->>'target_metric', data->>'kpi', '')) like '%' || lower(p_metric) || '%'
  and (p_date is null or coalesce(public.safe_date(data->>'effective_from'), public.safe_date(data->>'valid_from'), '1900-01-01'::date) <= p_date)
order by coalesce(public.safe_date(data->>'effective_from'), public.safe_date(data->>'valid_from'), '1900-01-01'::date) desc, row_num desc
limit 1
$$;

-- 2027 plan
create table public.plan_event (
  id int primary key default 1 check (id = 1),
  name text not null, city text not null, start_date date not null, end_date date not null,
  marketing_budget numeric not null, target_base int not null, target_expected int not null, target_stretch int not null,
  seat_cap_per_day int not null, updated_at timestamptz not null default now()
);
create table public.plan_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('bet','budget_line','reduction')),
  name text not null, description text,
  budget numeric not null default 0, expected_added int not null default 0,
  owner text, status text not null default 'planned', sort int not null default 0,
  updated_at timestamptz not null default now()
);
create table public.plan_gates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, gate_date date not null, title text not null, criteria text not null,
  threshold_pct numeric, sort int not null default 0, updated_at timestamptz not null default now()
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null, owner text, due_date date, status text not null default 'todo',
  plan_item_id uuid references public.plan_items(id) on delete set null, campaign_id text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.plan_event, public.plan_items, public.plan_gates, public.tasks to authenticated;
grant all on public.plan_event, public.plan_items, public.plan_gates, public.tasks to service_role;
alter table public.plan_event enable row level security;
alter table public.plan_items enable row level security;
alter table public.plan_gates enable row level security;
alter table public.tasks enable row level security;
create policy "read" on public.plan_event for select to authenticated using (true);
create policy "admin edit" on public.plan_event for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "read" on public.plan_gates for select to authenticated using (true);
create policy "admin all" on public.plan_gates for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "read" on public.plan_items for select to authenticated using (true);
create policy "editors all" on public.plan_items for all to authenticated using (public.is_editor(auth.uid())) with check (public.is_editor(auth.uid()));
create policy "read" on public.tasks for select to authenticated using (true);
create policy "editors all" on public.tasks for all to authenticated using (public.is_editor(auth.uid())) with check (public.is_editor(auth.uid()));
create trigger log_plan_event after insert or update or delete on public.plan_event for each row execute function public.log_change();
create trigger log_plan_items after insert or update or delete on public.plan_items for each row execute function public.log_change();
create trigger log_plan_gates after insert or update or delete on public.plan_gates for each row execute function public.log_change();
create trigger log_tasks after insert or update or delete on public.tasks for each row execute function public.log_change();

insert into public.plan_event values (1,'ZENITH ''27','Kolkata','2027-03-12','2027-03-14',300000,2460,2900,3200,2200, now());
insert into public.plan_items(kind,name,description,budget,expected_added,owner,status,sort) values
 ('bet','College contingents','Manpower-led college partnerships',0,500,'Partnerships lead','planned',1),
 ('bet','Hype Engine','Speakers, headline act, reveals, reels',110000,330,'Content lead','planned',2),
 ('bet','Commitment Engine','Reconfirm, transfer, waitlist',8000,300,'Ops lead','planned',3),
 ('bet','Referral squads','Paid on friends'' check-ins',35000,200,'Community lead','planned',4),
 ('bet','Road to ZENITH pilot','Online prelims → Day-2 finals',15000,70,'Events lead','planned',5),
 ('budget_line','Kept 2025 channels',null,103000,0,null,'planned',6),
 ('budget_line','Outreach tools',null,15000,0,null,'planned',7),
 ('budget_line','Scale-up reserve','Released at G3',14000,0,null,'held',8),
 ('reduction','Broad paid social → retargeting only',null,0,-250,null,'planned',9);
insert into public.plan_gates(code,gate_date,title,criteria,threshold_pct,sort) values
 ('G1','2027-01-15','Set-up','MoUs signed, first reveal tested',null,1),
 ('G2','2027-02-12','Momentum','51% of target registered',51,2),
 ('G3','2027-02-26','Scale','78% of target registered; release the ₹14K reserve',78,3),
 ('G4','2027-03-05','Commit','90% of target registered; reconfirm replies, travel proof',90,4),
 ('G5','2027-03-10','Final release','Final waitlist release; stop stay passes near the seat cap',null,5);

create or replace function public.plan_summary()
returns jsonb language sql stable security invoker set search_path = public as $$
select jsonb_build_object(
  'event', (select to_jsonb(e) from plan_event e),
  'allocated', (select coalesce(sum(budget),0) from plan_items),
  'bets_budget', (select coalesce(sum(budget),0) from plan_items where kind='bet'),
  'expected_added', (select coalesce(sum(expected_added),0) from plan_items),
  'gross_added', (select coalesce(sum(expected_added),0) from plan_items where expected_added > 0),
  'bets', (select count(*) from plan_items where kind='bet')
)
$$;
grant execute on function public.metrics_summary(text,date,date), public.metrics_daily(text), public.registration_pace(), public.target_on(text,date), public.plan_summary(), public.import_rows(text,jsonb,int), public.reset_source_data() to authenticated;
