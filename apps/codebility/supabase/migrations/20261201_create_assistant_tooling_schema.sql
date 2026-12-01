alter table public.tasks
  add column if not exists project_id uuid,
  add column if not exists board_id uuid,
  add column if not exists sprint_id uuid,
  add column if not exists version integer not null default 1,
  add column if not exists labels text[] not null default '{}'::text[],
  add column if not exists deleted_at timestamptz,
  add column if not exists search_vector tsvector generated always as (
    to_tsvector('simple'::regconfig, coalesce(title, '') || ' ' || coalesce(description, ''))
  ) stored;

update public.tasks t
   set board_id = b.id,
       project_id = b.project_id
  from public.kanban_columns c
  join public.kanban_boards b on b.id = c.board_id
 where t.kanban_column_id = c.id
   and (t.board_id is distinct from b.id or t.project_id is distinct from b.project_id);

update public.tasks t
   set sprint_id = (
     select s.id
       from public.kanban_sprints s
      where s.board_id = t.board_id
      order by (s.start_at <= now() and s.end_at >= now()) desc, s.start_at desc
      limit 1
   )
 where t.sprint_id is null
   and t.board_id is not null
   and exists (
     select 1 from public.kanban_sprints s where s.board_id = t.board_id
   );

create or replace function public.tasks_maintain_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_board_id uuid;
  v_project_id uuid;
  v_sprint_id uuid;
  v_sprint_board_id uuid;
begin
  if tg_op = 'UPDATE' then
    new.version := coalesce(old.version, 0) + 1;
  end if;

  if new.kanban_column_id is not null then
    select c.board_id, b.project_id
      into v_board_id, v_project_id
      from public.kanban_columns c
      left join public.kanban_boards b on b.id = c.board_id
     where c.id = new.kanban_column_id;

    new.board_id := v_board_id;
    new.project_id := v_project_id;

    if v_board_id is not null then
      if new.sprint_id is not null then
        select s.board_id
          into v_sprint_board_id
          from public.kanban_sprints s
         where s.id = new.sprint_id;
      end if;

      if v_sprint_board_id is distinct from v_board_id then
        select s.id
          into v_sprint_id
          from public.kanban_sprints s
         where s.board_id = v_board_id
         order by (s.start_at <= now() and s.end_at >= now()) desc, s.start_at desc
         limit 1;
        new.sprint_id := v_sprint_id;
      end if;
    end if;
  end if;

  return new;
end;
$$;

create or replace trigger tasks_maintain_location
  before insert or update on public.tasks
  for each row execute function public.tasks_maintain_location();

create or replace function public.project_of_task(p_task uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.project_id
    from public.tasks t
   where t.id = p_task
$$;

revoke execute on function public.project_of_task(uuid) from public, anon;

grant execute on function public.project_of_task(uuid) to authenticated;

create index if not exists tasks_project_sprint_column_position_idx
  on public.tasks (project_id, sprint_id, kanban_column_id, position);

create index if not exists tasks_codev_due_date_idx
  on public.tasks (codev_id, due_date);

create index if not exists tasks_project_updated_at_idx
  on public.tasks (project_id, updated_at desc);

create index if not exists tasks_labels_gin_idx
  on public.tasks using gin (labels);

create index if not exists tasks_search_vector_gin_idx
  on public.tasks using gin (search_vector);

create table if not exists public.assistant_proposals (
  id uuid primary key default gen_random_uuid(),
  codev_id uuid not null references public.codev (id) on delete cascade,
  conversation_id uuid references public.assistant_conversations (id) on delete set null,
  tool text not null,
  summary text not null,
  diff jsonb not null default '[]'::jsonb,
  blast_radius jsonb not null default '{}'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'executed', 'cancelled', 'expired')),
  idempotency_key text,
  result jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  executed_at timestamptz
);

create unique index if not exists assistant_proposals_codev_idempotency_key_uidx
  on public.assistant_proposals (codev_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists assistant_proposals_codev_created_at_idx
  on public.assistant_proposals (codev_id, created_at desc);

create table if not exists public.assistant_idempotency (
  codev_id uuid not null references public.codev (id) on delete cascade,
  key text not null,
  tool text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (codev_id, key)
);

create table if not exists public.assistant_preferences (
  codev_id uuid primary key references public.codev (id) on delete cascade,
  default_project_id uuid references public.projects (id) on delete set null,
  default_sprint_id uuid references public.kanban_sprints (id) on delete set null,
  timezone text default 'UTC',
  due_time text,
  notification_rules jsonb not null default '{}'::jsonb,
  verbosity text,
  updated_at timestamptz not null default now()
);

create table if not exists public.task_activity (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  project_id uuid,
  actor_id uuid,
  type text not null,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);

create index if not exists task_activity_task_created_at_idx
  on public.task_activity (task_id, created_at desc);

create index if not exists task_activity_project_created_at_idx
  on public.task_activity (project_id, created_at desc);

create table if not exists public.task_checklist_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  label text not null,
  done boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists task_checklist_items_task_position_idx
  on public.task_checklist_items (task_id, position);

alter table public.assistant_proposals enable row level security;

alter table public.assistant_idempotency enable row level security;

alter table public.assistant_preferences enable row level security;

alter table public.task_activity enable row level security;

alter table public.task_checklist_items enable row level security;

drop policy if exists assistant_proposals_owner on public.assistant_proposals;

create policy assistant_proposals_owner
  on public.assistant_proposals
  for all
  to authenticated
  using (auth.uid() = codev_id)
  with check (auth.uid() = codev_id);

drop policy if exists assistant_idempotency_owner on public.assistant_idempotency;

create policy assistant_idempotency_owner
  on public.assistant_idempotency
  for all
  to authenticated
  using (auth.uid() = codev_id)
  with check (auth.uid() = codev_id);

drop policy if exists assistant_preferences_owner on public.assistant_preferences;

create policy assistant_preferences_owner
  on public.assistant_preferences
  for all
  to authenticated
  using (auth.uid() = codev_id)
  with check (auth.uid() = codev_id);

drop policy if exists task_activity_select_project on public.task_activity;

create policy task_activity_select_project
  on public.task_activity
  for select
  to authenticated
  using (
    public.is_admin()
    or public.is_project_member(coalesce(project_id, public.project_of_task(task_id)))
  );

drop policy if exists task_activity_insert_project on public.task_activity;

create policy task_activity_insert_project
  on public.task_activity
  for insert
  to authenticated
  with check (
    public.is_admin()
    or public.is_project_member(coalesce(project_id, public.project_of_task(task_id)))
  );

drop policy if exists task_checklist_items_project on public.task_checklist_items;

create policy task_checklist_items_project
  on public.task_checklist_items
  for all
  to authenticated
  using (
    public.is_admin()
    or public.is_project_member(public.project_of_task(task_id))
  )
  with check (
    public.is_admin()
    or public.is_project_member(public.project_of_task(task_id))
  );

revoke all on table public.assistant_proposals, public.assistant_idempotency, public.assistant_preferences, public.task_activity, public.task_checklist_items from anon;

grant select, insert, update, delete on table public.assistant_proposals, public.assistant_preferences, public.task_checklist_items to authenticated;

grant select, insert, update on table public.assistant_idempotency to authenticated;

grant select, insert on table public.task_activity to authenticated;

create or replace view public.member_open_tasks
with (security_invoker = true) as
select
  t.codev_id as assignee_id,
  t.project_id,
  count(*) as open_count,
  count(*) filter (where t.due_date < current_date) as overdue_count,
  min(t.due_date) as min_due_date,
  max(t.due_date) as max_due_date
from public.tasks t
where t.is_archive = false
  and t.deleted_at is null
group by t.codev_id, t.project_id;

revoke all on table public.member_open_tasks from anon, authenticated;

grant select on table public.member_open_tasks to authenticated;
