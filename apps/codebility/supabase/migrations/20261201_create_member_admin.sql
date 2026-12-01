create table if not exists public.member_admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  target_id uuid,
  action text not null,
  before jsonb not null default '{}'::jsonb,
  after jsonb not null default '{}'::jsonb,
  project_id uuid,
  reason text,
  created_at timestamptz not null default now()
);

alter table public.member_admin_audit enable row level security;

create policy member_admin_audit_admin_select
  on public.member_admin_audit
  for select
  to authenticated
  using (public.is_admin());

create policy member_admin_audit_admin_insert
  on public.member_admin_audit
  for insert
  to authenticated
  with check (public.is_admin() and actor_id = auth.uid());

create index if not exists member_admin_audit_target_created_at_idx
  on public.member_admin_audit (target_id, created_at desc);

create index if not exists member_admin_audit_created_at_idx
  on public.member_admin_audit (created_at desc);

create or replace function public.admin_update_member_access(
  p_target_id uuid,
  p_role_id integer default null,
  p_availability boolean default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_target public.codev%rowtype;
  v_other_admins integer;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1
      from public.codev c
     where c.id = v_actor
       and c.role_id = 1
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_actor = p_target_id then
    raise exception 'cannot change your own access' using errcode = '22023';
  end if;

  delete from public.member_admin_audit
   where created_at < now() - interval '1 year';

  if p_role_id is null and p_availability is null then
    raise exception 'no access change requested' using errcode = '22023';
  end if;

  if p_reason is not null and length(p_reason) > 500 then
    raise exception 'reason is too long' using errcode = '22001';
  end if;

  select *
    into v_target
    from public.codev
   where id = p_target_id
     and application_status = 'passed';

  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;

  if p_role_id is not null and not exists (
    select 1 from public.roles where id = p_role_id
  ) then
    raise exception 'role not found' using errcode = 'P0002';
  end if;

  if (
    (p_role_id is not null and p_role_id <> 1 and v_target.role_id = 1)
    or (p_availability is false and v_target.role_id = 1)
  ) then
    select count(*)
      into v_other_admins
      from public.codev c
     where c.id <> p_target_id
       and c.role_id = 1
       and c.application_status = 'passed'
       and coalesce(c.availability_status, true)
       and coalesce(c.internal_status, '') <> 'INACTIVE';

    if v_other_admins = 0 then
      raise exception 'cannot remove the last active admin' using errcode = '22023';
    end if;
  end if;

  if p_role_id is not null and p_role_id is distinct from v_target.role_id then
    update public.codev
       set role_id = p_role_id,
           updated_at = now()
     where id = p_target_id;

    insert into public.member_admin_audit (
      actor_id, target_id, action, before, after, reason
    ) values (
      v_actor,
      p_target_id,
      'role_change',
      jsonb_build_object('role_id', v_target.role_id),
      jsonb_build_object('role_id', p_role_id),
      p_reason
    );
  end if;

  if p_availability is not null and (
    p_availability is distinct from v_target.availability_status
    or (p_availability = true and v_target.internal_status = 'INACTIVE')
  ) then
    update public.codev
       set availability_status = p_availability,
           internal_status = case
             when p_availability = true and internal_status = 'INACTIVE'
               then 'GRADUATED'
             else internal_status
           end,
           updated_at = now()
     where id = p_target_id;

    insert into public.member_admin_audit (
      actor_id, target_id, action, before, after, reason
    ) values (
      v_actor,
      p_target_id,
      'status_change',
      jsonb_build_object(
        'availability_status', v_target.availability_status,
        'internal_status', v_target.internal_status
      ),
      jsonb_build_object(
        'availability_status', p_availability,
        'internal_status',
        case
          when p_availability = true and v_target.internal_status = 'INACTIVE'
            then 'GRADUATED'
          else v_target.internal_status
        end
      ),
      p_reason
    );
  end if;
end;
$$;

create or replace function public.remove_project_member(
  p_project_id uuid,
  p_codev_id uuid,
  p_reason text default null
)
returns table (unassigned_tasks integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_member public.project_members%rowtype;
  v_is_admin boolean;
  v_is_leader boolean;
  v_leader_count integer;
  v_unassigned integer := 0;
  v_done integer := 0;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  if p_reason is not null and length(p_reason) > 500 then
    raise exception 'reason is too long' using errcode = '22001';
  end if;

  select *
    into v_member
    from public.project_members
   where project_id = p_project_id
     and codev_id = p_codev_id;

  if not found then
    raise exception 'project member not found' using errcode = 'P0002';
  end if;

  select exists (
    select 1
      from public.codev c
     where c.id = v_actor
       and c.role_id = 1
  ) into v_is_admin;

  select exists (
    select 1
      from public.project_members pm
     where pm.project_id = p_project_id
       and pm.codev_id = v_actor
       and pm.role = 'team_leader'
  ) into v_is_leader;

  if not v_is_admin and not v_is_leader then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  delete from public.member_admin_audit
   where created_at < now() - interval '1 year';

  if v_member.role = 'team_leader' then
    select count(*)
      into v_leader_count
      from public.project_members pm
     where pm.project_id = p_project_id
       and pm.role = 'team_leader';

    if v_leader_count <= 1 then
      raise exception 'cannot remove the last team leader' using errcode = '22023';
    end if;
  end if;

  with project_columns as (
    select kc.id, lower(trim(kc.name)) as column_name
      from public.kanban_columns kc
      join public.kanban_boards kb on kb.id = kc.board_id
     where kb.project_id = p_project_id
  ),
  updated as (
    update public.tasks t
       set codev_id = null,
           updated_at = now()
     where t.codev_id = p_codev_id
       and t.is_archive = false
       and t.kanban_column_id in (
         select id
           from project_columns
          where column_name not in ('done', 'completed')
       )
    returning t.id
  )
  select count(*) into v_unassigned from updated;

  select count(*)
    into v_done
    from public.tasks t
   where t.codev_id = p_codev_id
     and (
       t.is_archive = true
       or t.kanban_column_id in (
         select id
           from (
             select kc.id, lower(trim(kc.name)) as column_name
               from public.kanban_columns kc
               join public.kanban_boards kb on kb.id = kc.board_id
              where kb.project_id = p_project_id
           ) done_columns
          where column_name in ('done', 'completed')
       )
     );

  insert into public.member_admin_audit (
    actor_id, target_id, action, before, after, project_id, reason
  ) values (
    v_actor,
    p_codev_id,
    'project_member_remove',
    jsonb_build_object('role', v_member.role, 'joined_at', v_member.joined_at),
    jsonb_build_object('unassigned_tasks', v_unassigned, 'done_tasks_preserved', v_done),
    p_project_id,
    p_reason
  );

  delete from public.project_members
   where project_id = p_project_id
     and codev_id = p_codev_id;

  return query select v_unassigned;
end;
$$;

revoke execute on function public.admin_update_member_access(uuid, integer, boolean, text) from public, anon;
revoke execute on function public.remove_project_member(uuid, uuid, text) from public, anon;

revoke all on public.member_admin_audit from public, anon;
grant select, insert on public.member_admin_audit to authenticated;

grant execute on function public.admin_update_member_access(uuid, integer, boolean, text) to authenticated;
grant execute on function public.remove_project_member(uuid, uuid, text) to authenticated;
