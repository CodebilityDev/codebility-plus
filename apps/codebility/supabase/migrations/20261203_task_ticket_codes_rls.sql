alter table public.task_ticket_codes enable row level security;

drop policy if exists task_ticket_codes_access on public.task_ticket_codes;

create policy task_ticket_codes_access
on public.task_ticket_codes
for all
to authenticated
using (
  exists (
    select 1
    from public.tasks t
    where t.id = task_ticket_codes.task_id
      and (
        public.is_project_member(public.project_of_task(t.id))
        or public.has_permission('kanban')
        or public.is_current_user_admin()
      )
  )
)
with check (
  exists (
    select 1
    from public.tasks t
    where t.id = task_ticket_codes.task_id
      and (
        public.is_project_member(public.project_of_task(t.id))
        or public.has_permission('kanban')
        or public.is_current_user_admin()
      )
  )
);
