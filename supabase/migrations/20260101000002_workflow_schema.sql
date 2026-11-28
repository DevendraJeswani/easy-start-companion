-- Execution layer: tasks (assignee + approval), weekly metrics, AI proposals, activity log, conversations, thresholds.

-- ---------- activity log (who did what; written by triggers and definer functions) ----------
create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  actor_email text,
  action text not null,
  entity text not null,
  entity_id text,
  summary text not null,
  detail jsonb
);
alter table public.activity_log enable row level security;
drop policy if exists "roles read activity" on public.activity_log;
create policy "roles read activity" on public.activity_log for select to authenticated
  using ((select public.has_any_role((select auth.uid()))));
-- no insert/update/delete policies: only SECURITY DEFINER code writes here.

create or replace function public.log_activity(p_action text, p_entity text, p_entity_id text, p_summary text, p_detail jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into public.activity_log(actor, actor_email, action, entity, entity_id, summary, detail)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), p_action, p_entity, p_entity_id, p_summary, p_detail)
$$;
revoke execute on function public.log_activity(text, text, text, text, jsonb) from public, anon;
grant execute on function public.log_activity(text, text, text, text, jsonb) to authenticated, service_role;

-- ---------- tasks ----------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status text not null default 'todo' check (status in ('todo','in_progress','blocked','done')),
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  owner text,                                   -- free-text team label (kept for compatibility)
  assigned_to uuid references auth.users(id) on delete set null,
  due_date date,
  campaign_id text,
  plan_item_id uuid references public.plan_items(id) on delete set null,
  source text not null default 'manual' check (source in ('manual','ai')),
  proposal_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- If the table already existed (older schema), add the new columns.
alter table public.tasks add column if not exists description text;
alter table public.tasks add column if not exists priority text not null default 'medium';
alter table public.tasks add column if not exists assigned_to uuid references auth.users(id) on delete set null;
alter table public.tasks add column if not exists source text not null default 'manual';
alter table public.tasks add column if not exists proposal_id uuid;
alter table public.tasks add column if not exists updated_at timestamptz not null default now();
alter table public.tasks enable row level security;

drop policy if exists "roles read tasks" on public.tasks;
create policy "roles read tasks" on public.tasks for select to authenticated using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "editors insert tasks" on public.tasks;
create policy "editors insert tasks" on public.tasks for insert to authenticated with check ((select public.is_editor((select auth.uid()))));
drop policy if exists "editors update tasks" on public.tasks;
create policy "editors update tasks" on public.tasks for update to authenticated
  using ((select public.is_editor((select auth.uid())))) with check ((select public.is_editor((select auth.uid()))));
drop policy if exists "assignee updates own task" on public.tasks;
create policy "assignee updates own task" on public.tasks for update to authenticated
  using (assigned_to = (select auth.uid())) with check (assigned_to = (select auth.uid()));
drop policy if exists "editors delete tasks" on public.tasks;
create policy "editors delete tasks" on public.tasks for delete to authenticated using ((select public.is_editor((select auth.uid()))));

-- Members (non-editors) may change ONLY the status of a task assigned to them.
create or replace function public.tasks_guard() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if not public.is_editor(auth.uid()) and auth.role() is distinct from 'service_role' then
    if (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'Members can only update the status of tasks assigned to them';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before update on public.tasks for each row execute function public.tasks_guard();

create or replace function public.tasks_audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity('task_created', 'task', new.id::text, 'Task created: ' || new.title,
      jsonb_build_object('source', new.source, 'assigned_to', new.assigned_to, 'proposal_id', new.proposal_id));
  elsif new.status is distinct from old.status then
    perform public.log_activity('task_status', 'task', new.id::text, 'Task "' || new.title || '": ' || old.status || ' → ' || new.status);
  end if;
  return new;
end $$;
drop trigger if exists tasks_audit on public.tasks;
create trigger tasks_audit after insert or update on public.tasks for each row execute function public.tasks_audit();

-- ---------- weekly metrics (2027 campaign inputs; 'Simulated' rows are demo data) ----------
create table if not exists public.weekly_metrics (
  id uuid primary key default gen_random_uuid(),
  week_ending date not null unique,
  registrations_cum int not null check (registrations_cum >= 0),
  identified_cum int,
  spend_cum numeric,
  source text not null default 'Actual' check (source in ('Actual','Simulated')),
  notes text,
  entered_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.weekly_metrics enable row level security;
drop policy if exists "roles read weekly" on public.weekly_metrics;
create policy "roles read weekly" on public.weekly_metrics for select to authenticated using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "editors write weekly" on public.weekly_metrics;
create policy "editors write weekly" on public.weekly_metrics for all to authenticated
  using ((select public.is_editor((select auth.uid())))) with check ((select public.is_editor((select auth.uid()))));

-- ---------- scale / change / stop thresholds per bet (Assumed) ----------
create table if not exists public.plan_thresholds (
  bet text primary key references public.plan_items(name) on update cascade on delete cascade,
  metric text not null, metric2 text,
  direction text not null check (direction in ('higher_better','lower_better')),
  scale_at numeric, stop_at numeric, scale2_at numeric, stop2_at numeric,
  checkpoint text, scale_text text, change_text text, stop_text text
);
alter table public.plan_thresholds enable row level security;
drop policy if exists "roles read thresholds" on public.plan_thresholds;
create policy "roles read thresholds" on public.plan_thresholds for select to authenticated using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "admins write thresholds" on public.plan_thresholds;
create policy "admins write thresholds" on public.plan_thresholds for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));

-- ---------- AI proposals (copilot suggestions; only admin/manager can confirm) ----------
create table if not exists public.ai_proposals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('create_task','reallocate_budget')),
  title text not null,
  rationale text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  proposed_by uuid default auth.uid(),
  conversation_id uuid,
  decided_by uuid,
  decided_at timestamptz,
  result jsonb,
  created_at timestamptz not null default now()
);
alter table public.ai_proposals enable row level security;
drop policy if exists "roles read proposals" on public.ai_proposals;
create policy "roles read proposals" on public.ai_proposals for select to authenticated using ((select public.has_any_role((select auth.uid()))));
drop policy if exists "roles insert own proposals" on public.ai_proposals;
create policy "roles insert own proposals" on public.ai_proposals for insert to authenticated
  with check ((select public.has_any_role((select auth.uid()))) and proposed_by = (select auth.uid()) and status = 'pending');
-- no update policy: status changes go through approve_proposal / reject_proposal.

create or replace function public.create_proposal(p_kind text, p_title text, p_payload jsonb, p_rationale text default null, p_conversation uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  insert into public.ai_proposals(kind, title, payload, rationale, conversation_id, proposed_by)
  values (p_kind, p_title, coalesce(p_payload, '{}'::jsonb), p_rationale, p_conversation, auth.uid())
  returning id into v_id;
  perform public.log_activity('proposal_created', 'proposal', v_id::text, 'AI proposed: ' || p_title, p_payload);
  return v_id;
end $$;

create or replace function public.approve_proposal(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pr public.ai_proposals; v_task uuid; v_from public.plan_items; v_to public.plan_items; v_amt numeric; t jsonb; v_assignee uuid;
begin
  if not public.is_editor(auth.uid()) then raise exception 'Only admins and managers can approve proposals'; end if;
  select * into pr from public.ai_proposals where id = p_id for update;
  if not found then raise exception 'Proposal not found'; end if;
  if pr.status <> 'pending' then raise exception 'Proposal already %', pr.status; end if;

  if pr.kind = 'reallocate_budget' then
    v_amt := (pr.payload->>'amount')::numeric;
    select * into v_from from public.plan_items where name = pr.payload->>'from' for update;
    select * into v_to from public.plan_items where name = pr.payload->>'to' for update;
    if v_from.id is null or v_to.id is null then raise exception 'Unknown budget line'; end if;
    if v_amt is null or v_amt <= 0 or v_amt > v_from.budget then raise exception 'Invalid amount (available: %)', v_from.budget; end if;
    update public.plan_items set budget = budget - v_amt, updated_at = now() where id = v_from.id;
    update public.plan_items set budget = budget + v_amt, updated_at = now() where id = v_to.id;
    perform public.log_activity('budget_reallocated', 'plan_item', v_to.id::text,
      format('Moved ₹%s from %s to %s', v_amt, v_from.name, v_to.name), pr.payload);
    t := pr.payload->'task';
    if t is not null then
      insert into public.tasks(title, description, due_date, assigned_to, plan_item_id, source, proposal_id, priority)
      values (t->>'title', t->>'description', nullif(t->>'due_date','')::date, nullif(t->>'assigned_to','')::uuid, v_to.id, 'ai', pr.id, coalesce(t->>'priority','high'))
      returning id into v_task;
    end if;
  elsif pr.kind = 'create_task' then
    t := pr.payload;
    v_assignee := nullif(t->>'assigned_to','')::uuid;
    insert into public.tasks(title, description, due_date, assigned_to, plan_item_id, source, proposal_id, priority)
    values (t->>'title', t->>'description', nullif(t->>'due_date','')::date, v_assignee,
      (select id from public.plan_items where name = t->>'plan_item'), 'ai', pr.id, coalesce(t->>'priority','medium'))
    returning id into v_task;
  end if;

  update public.ai_proposals set status = 'approved', decided_by = auth.uid(), decided_at = now(),
    result = jsonb_build_object('task_id', v_task) where id = pr.id;
  perform public.log_activity('proposal_approved', 'proposal', pr.id::text, 'Approved: ' || pr.title, jsonb_build_object('task_id', v_task));
  return jsonb_build_object('proposal_id', pr.id, 'task_id', v_task);
end $$;

create or replace function public.reject_proposal(p_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare pr public.ai_proposals;
begin
  if not public.is_editor(auth.uid()) then raise exception 'Only admins and managers can reject proposals'; end if;
  select * into pr from public.ai_proposals where id = p_id for update;
  if not found or pr.status <> 'pending' then raise exception 'Proposal not pending'; end if;
  update public.ai_proposals set status = 'rejected', decided_by = auth.uid(), decided_at = now(),
    result = jsonb_build_object('reason', p_reason) where id = p_id;
  perform public.log_activity('proposal_rejected', 'proposal', p_id::text, 'Rejected: ' || pr.title, jsonb_build_object('reason', p_reason));
end $$;

revoke execute on function public.approve_proposal(uuid) from public, anon;
revoke execute on function public.reject_proposal(uuid, text) from public, anon;
revoke execute on function public.create_proposal(text, text, jsonb, text, uuid) from public, anon;
grant execute on function public.approve_proposal(uuid), public.reject_proposal(uuid, text), public.create_proposal(text, text, jsonb, text, uuid) to authenticated, service_role;

-- ---------- admin: change a user's role (exactly one role per user) ----------
create or replace function public.admin_set_role(p_user uuid, p_role public.app_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'Only admins can change roles'; end if;
  if p_user = auth.uid() and p_role <> 'admin' then raise exception 'You cannot remove your own admin role'; end if;
  delete from public.user_roles where user_id = p_user;
  insert into public.user_roles(user_id, role) values (p_user, p_role);
  perform public.log_activity('role_changed', 'user', p_user::text, 'Role set to ' || p_role);
end $$;
revoke execute on function public.admin_set_role(uuid, public.app_role) from public, anon;
grant execute on function public.admin_set_role(uuid, public.app_role) to authenticated, service_role;

-- ---------- copilot conversations ----------
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text, created_at timestamptz not null default now()
);
create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  payload jsonb,              -- assistant structured answer: citations, assumptions, missing_data, proposed_action
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_conv on public.ai_messages(conversation_id, created_at);
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
drop policy if exists "own conversations" on public.ai_conversations;
create policy "own conversations" on public.ai_conversations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own messages" on public.ai_messages;
create policy "own messages" on public.ai_messages for all to authenticated
  using (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())))
  with check (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
