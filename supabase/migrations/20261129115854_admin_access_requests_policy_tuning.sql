-- Tune the Admin access request queue indexes and RLS policy evaluation.
create index if not exists admin_access_requests_reviewed_by_idx
  on public.admin_access_requests (reviewed_by);

drop policy if exists "admins read admin access requests" on public.admin_access_requests;
create policy "admins read admin access requests" on public.admin_access_requests
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'));

drop policy if exists "admins review admin access requests" on public.admin_access_requests;
create policy "admins review admin access requests" on public.admin_access_requests
  for update to authenticated
  using (public.has_role((select auth.uid()), 'admin'))
  with check (public.has_role((select auth.uid()), 'admin'));
