-- ZENITH Growth Center: base schema (rebuilt so it applies cleanly to an EMPTY Supabase project).
-- Idempotent where cheap. Roles in user_roles, enforced by RLS. Source sheets stored raw as jsonb.

-- ---------- roles ----------
do $$ begin create type public.app_role as enum ('admin','manager','member'); exception when duplicate_object then null; end $$;

create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create or replace function public.is_editor(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.user_roles where user_id = _user_id and role in ('admin','manager')) $$;

-- any signed-in user that has been given a role
create or replace function public.has_any_role(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.user_roles where user_id = _user_id) $$;

drop policy if exists "read own role" on public.user_roles;
create policy "read own role" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "admins manage roles" on public.user_roles;
create policy "admins manage roles" on public.user_roles for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

-- ---------- profiles (display names / assignee list) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "roles read profiles" on public.profiles;
create policy "roles read profiles" on public.profiles for select to authenticated
  using ((select public.has_any_role((select auth.uid()))) or id = (select auth.uid()));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_roles(user_id, role) values (new.id, 'member') on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- safe casts used by the views ----------
create or replace function public.safe_ts(t text) returns timestamp language plpgsql immutable as
$$ begin return nullif(t, '')::timestamp; exception when others then return null; end $$;
create or replace function public.safe_date(t text) returns date language plpgsql immutable as
$$ begin return nullif(t, '')::timestamp::date; exception when others then return null; end $$;
create or replace function public.safe_num(t text) returns numeric language plpgsql immutable as
$$ begin return nullif(t, '')::numeric; exception when others then return null; end $$;

-- ---------- datasets, change log, checks ----------
create table if not exists public.datasets (
  id text primary key, label text not null, kind text not null default 'historical', imported_at timestamptz
);
alter table public.datasets enable row level security;
insert into public.datasets(id, label, kind) values ('2025', 'CampusFest 2025 (source data)', 'historical') on conflict do nothing;

create table if not exists public.change_log (
  id bigint generated always as identity primary key,
  table_name text not null, row_id text, action text not null,
  old_data jsonb, new_data jsonb,
  changed_by uuid default auth.uid(), changed_at timestamptz not null default now()
);
alter table public.change_log enable row level security;

create table if not exists public.data_check_expectations (
  metric text primary key, label text not null, expected numeric not null,
  tolerance_pct numeric not null default 0, sort int not null default 0
);
alter table public.data_check_expectations enable row level security;

-- ---------- source tables (one per sheet, raw jsonb) ----------
do $$
declare t text;
begin
  foreach t in array array['src_event','src_targets','src_campaigns','src_daily_marketing','src_people','src_engagement',
    'src_registrations','src_registration_history','src_checkins','src_readme','src_field_guide'] loop
    execute format('create table if not exists public.%I (id bigint generated always as identity primary key, row_num int not null, data jsonb not null, updated_at timestamptz not null default now())', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create or replace function public.log_src_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('zenith.bulk', true), '') = 'on' or coalesce(auth.role(), '') = 'service_role' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  insert into public.change_log(table_name, row_id, action, old_data, new_data)
  values (tg_table_name,
          coalesce(new.id, old.id)::text, tg_op,
          case when tg_op in ('UPDATE','DELETE') then old.data end,
          case when tg_op in ('INSERT','UPDATE') then new.data end);
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['src_event','src_targets','src_campaigns','src_daily_marketing','src_people','src_engagement',
    'src_registrations','src_registration_history','src_checkins','src_readme','src_field_guide'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_log', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_src_change()', t || '_log', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
    -- read: any role. write: admin only.
    execute format('drop policy if exists "roles read" on public.%I', t);
    execute format('create policy "roles read" on public.%I for select to authenticated using ((select public.has_any_role((select auth.uid()))))', t);
    execute format('drop policy if exists "admins write" on public.%I', t);
    execute format($p$create policy "admins write" on public.%I for all to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')))$p$, t);
    -- speed up the jsonb lookups the views do
    execute format('create index if not exists %I on public.%I (row_num)', t || '_rn', t);
  end loop;
end $$;

drop policy if exists "admins read log" on public.change_log;
create policy "admins read log" on public.change_log for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "admins read data checks" on public.data_check_expectations;
create policy "admins read data checks" on public.data_check_expectations for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "admins manage data checks" on public.data_check_expectations;
create policy "admins manage data checks" on public.data_check_expectations for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "roles read datasets" on public.datasets;
create policy "roles read datasets" on public.datasets for select to authenticated
  using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "admins write datasets" on public.datasets;
create policy "admins write datasets" on public.datasets for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));

-- ---------- import / reset (admin only; fixed allow-list, no caller-built SQL) ----------
create or replace function public.import_rows(p_table text, p_rows jsonb, p_offset integer)
returns integer language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only admins can import data'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be a JSON array'; end if;
  perform set_config('zenith.bulk', 'on', true);
  case p_table
    when 'src_event' then insert into public.src_event(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_targets' then insert into public.src_targets(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_campaigns' then insert into public.src_campaigns(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_daily_marketing' then insert into public.src_daily_marketing(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_people' then insert into public.src_people(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_engagement' then insert into public.src_engagement(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_registrations' then insert into public.src_registrations(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_registration_history' then insert into public.src_registration_history(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_checkins' then insert into public.src_checkins(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_readme' then insert into public.src_readme(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_field_guide' then insert into public.src_field_guide(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    else raise exception 'Unknown table %', p_table;
  end case;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.reset_source_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only admins can reset data'; end if;
  perform set_config('zenith.bulk', 'on', true);
  delete from public.src_event; delete from public.src_targets; delete from public.src_campaigns;
  delete from public.src_daily_marketing; delete from public.src_people; delete from public.src_engagement;
  delete from public.src_registrations; delete from public.src_registration_history; delete from public.src_checkins;
  delete from public.src_readme; delete from public.src_field_guide;
  insert into public.change_log(table_name, action) values ('all source tables', 'RESET');
  update public.datasets set imported_at = null where id = '2025';
end $$;

revoke execute on function public.import_rows(text, jsonb, integer) from public, anon;
grant execute on function public.import_rows(text, jsonb, integer) to authenticated, service_role;
revoke execute on function public.reset_source_data() from public, anon;
grant execute on function public.reset_source_data() to authenticated, service_role;

-- ---------- 2027 plan tables ----------
create table if not exists public.plan_event (
  id int primary key default 1 check (id = 1),
  name text not null, city text not null, start_date date not null, end_date date not null,
  marketing_budget numeric not null, target_base int not null, target_expected int not null, target_stretch int not null,
  seat_cap_per_day int not null, forecast_recovery numeric not null default 0.37,
  updated_at timestamptz not null default now()
);
create table if not exists public.plan_gates (
  id uuid primary key default gen_random_uuid(), code text not null unique, title text not null, gate_date date not null,
  threshold_pct numeric, criteria text not null, sort int not null default 0, updated_at timestamptz not null default now()
);
create table if not exists public.plan_items (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('bet','kept','tools','reserve')),
  name text not null unique, description text, budget numeric not null default 0, expected_added int not null default 0,
  owner text, status text not null default 'planned', sort int not null default 0, updated_at timestamptz not null default now()
);
alter table public.plan_event enable row level security;
alter table public.plan_gates enable row level security;
alter table public.plan_items enable row level security;

drop policy if exists "roles read plan event" on public.plan_event;
create policy "roles read plan event" on public.plan_event for select to authenticated using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "admins write plan event" on public.plan_event;
create policy "admins write plan event" on public.plan_event for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "roles read plan gates" on public.plan_gates;
create policy "roles read plan gates" on public.plan_gates for select to authenticated using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "admins write plan gates" on public.plan_gates;
create policy "admins write plan gates" on public.plan_gates for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "roles read plan items" on public.plan_items;
create policy "roles read plan items" on public.plan_items for select to authenticated using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "editors write plan items" on public.plan_items;
create policy "editors write plan items" on public.plan_items for all to authenticated
  using ((select public.is_editor((select auth.uid())))) with check ((select public.is_editor((select auth.uid()))));
