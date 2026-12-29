alter table public.tasks
  add column if not exists task_variant text not null default 'regular';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tasks_task_variant_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_task_variant_check
      check (task_variant in ('regular', 'developer'));
  end if;
end
$$;

alter table public.task_checklist_items
  add column if not exists commit_hash text;

create table if not exists public.task_images (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  uploaded_by uuid references public.codev (id) on delete set null,
  storage_path text not null unique,
  public_url text not null,
  mime_type text,
  size_bytes integer,
  status text not null default 'pending' check (status in ('pending', 'used', 'unused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists task_images_task_id_idx
  on public.task_images (task_id);

create index if not exists task_images_status_updated_at_idx
  on public.task_images (status, updated_at);

create table if not exists public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  uploaded_by uuid references public.codev (id) on delete set null,
  storage_path text not null unique,
  file_name text not null,
  mime_type text,
  size_bytes integer,
  status text not null default 'pending' check (status in ('pending', 'used', 'unused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists task_attachments_task_id_idx
  on public.task_attachments (task_id);

create index if not exists task_attachments_status_updated_at_idx
  on public.task_attachments (status, updated_at);

alter table public.task_images enable row level security;
alter table public.task_attachments enable row level security;

drop policy if exists task_images_select_access on public.task_images;

create policy task_images_select_access
  on public.task_images
  for select
  to authenticated
  using (
    public.is_admin()
    or uploaded_by = auth.uid()
    or (project_id is not null and public.is_project_member(project_id))
    or (task_id is not null and public.is_project_member(public.project_of_task(task_id)))
  );

drop policy if exists task_images_insert_access on public.task_images;

create policy task_images_insert_access
  on public.task_images
  for insert
  to authenticated
  with check (
    uploaded_by = auth.uid()
    and (
      public.is_admin()
      or (
        (project_id is null or public.is_project_member(project_id))
        and (task_id is null or public.is_project_member(public.project_of_task(task_id)))
      )
    )
  );

drop policy if exists task_attachments_select_access on public.task_attachments;

create policy task_attachments_select_access
  on public.task_attachments
  for select
  to authenticated
  using (
    public.is_admin()
    or uploaded_by = auth.uid()
    or (project_id is not null and public.is_project_member(project_id))
    or (task_id is not null and public.is_project_member(public.project_of_task(task_id)))
  );

drop policy if exists task_attachments_insert_access on public.task_attachments;

create policy task_attachments_insert_access
  on public.task_attachments
  for insert
  to authenticated
  with check (
    uploaded_by = auth.uid()
    and (
      public.is_admin()
      or (
        (project_id is null or public.is_project_member(project_id))
        and (task_id is null or public.is_project_member(public.project_of_task(task_id)))
      )
    )
  );

revoke all on table public.task_images, public.task_attachments from anon, authenticated;

grant select, insert on table public.task_images, public.task_attachments to authenticated;

grant select, insert, update, delete on table public.task_images, public.task_attachments to service_role;

notify pgrst, 'reload schema';
