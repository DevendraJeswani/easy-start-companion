-- Admin access requests are a review queue only. A request never grants a role.
create table if not exists public.admin_access_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null
);
create unique index if not exists admin_access_requests_one_pending_email
  on public.admin_access_requests (lower(email)) where status = 'pending';
create index if not exists admin_access_requests_status_requested
  on public.admin_access_requests (status, requested_at desc);
create index if not exists admin_access_requests_reviewed_by_idx
  on public.admin_access_requests (reviewed_by);
alter table public.admin_access_requests enable row level security;
revoke all on public.admin_access_requests from anon, authenticated;
grant select, update on public.admin_access_requests to authenticated;
grant all on public.admin_access_requests to service_role;
drop policy if exists "admins read admin access requests" on public.admin_access_requests;
create policy "admins read admin access requests" on public.admin_access_requests
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));
drop policy if exists "admins review admin access requests" on public.admin_access_requests;
create policy "admins review admin access requests" on public.admin_access_requests
  for update to authenticated
  using (public.has_role((select auth.uid()), 'admin'))
  with check (public.has_role((select auth.uid()), 'admin'));
