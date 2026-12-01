alter table public.codev
  add column if not exists points integer not null default 0;

update public.codev c
set points = coalesce(
  (
    select sum(cp.points)::integer
      from public.codev_points cp
     where cp.codev_id = c.id
  ),
  0
);

create or replace view public.codev_total_points as
 SELECT c.id AS codev_id,
    c.first_name,
    c.last_name,
    COALESCE(sum(cp.points), 0::bigint) AS skill_points,
    COALESCE(ap.points, 0) AS attendance_points,
    COALESCE(c.points, 0) + COALESCE(ap.points, 0) AS total_points
   FROM public.codev c
     LEFT JOIN public.codev_points cp ON c.id = cp.codev_id
     LEFT JOIN public.attendance_points ap ON c.id = ap.codev_id
  GROUP BY c.id, c.first_name, c.last_name, c.points, ap.points;

create or replace function public.award_task_points(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_column_name text;
  v_done boolean;
  v_award integer;
  v_recipient uuid;
  v_recipients uuid[];
  v_index integer;
begin
  if pg_trigger_depth() = 0 then
    raise exception 'award_task_points may only run from a trigger'
      using errcode = '42501';
  end if;

  select *
    into v_task
    from public.tasks
   where id = p_task_id
     for update;

  if not found
     or v_task.approved_at is not null
     or v_task.codev_id is null
     or coalesce(v_task.points, 0) <= 0 then
    return;
  end if;

  select kc.name
    into v_column_name
    from public.kanban_columns kc
   where kc.id = v_task.kanban_column_id;

  v_done := v_task.is_archive
    or lower(trim(coalesce(v_column_name, ''))) in ('done', 'completed');

  if not v_done then
    return;
  end if;

  v_recipients := array[v_task.codev_id];

  if v_task.sidekick_ids is not null then
    for v_recipient in
      select distinct sidekick_id::uuid
        from unnest(v_task.sidekick_ids) as sidekick_id
       where sidekick_id is not null
         and sidekick_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and sidekick_id::uuid <> v_task.codev_id
         and exists (
           select 1
             from public.codev c
            where c.id = sidekick_id::uuid
         )
    loop
      v_recipients := array_append(v_recipients, v_recipient);
    end loop;
  end if;

  for v_index in 1 .. coalesce(array_length(v_recipients, 1), 0) loop
    v_recipient := v_recipients[v_index];
    v_award := case
      when v_recipient = v_task.codev_id then v_task.points
      else floor(v_task.points * 0.5)::integer
    end;

    if v_award > 0 and not exists (
      select 1
        from public.points_history ph
       where ph.task_id = v_task.id
         and ph.codev_id = v_recipient
         and ph.type = 'task_completion'
    ) then
      update public.codev
         set points = coalesce(points, 0) + v_award,
             updated_at = now()
       where id = v_recipient;

      if v_task.skill_category_id is not null then
        update public.codev_points
           set points = coalesce(points, 0) + v_award,
               updated_at = now()
         where codev_id = v_recipient
           and skill_category_id = v_task.skill_category_id;

        if not found then
          insert into public.codev_points (
            codev_id, skill_category_id, points
          ) values (
            v_recipient, v_task.skill_category_id, v_award
          );
        end if;
      end if;

      insert into public.points_history (
        codev_id,
        skill_category_id,
        task_id,
        task_title,
        points,
        type,
        awarded_at
      ) values (
        v_recipient,
        v_task.skill_category_id,
        v_task.id,
        v_task.title,
        v_award,
        'task_completion',
        now()
      );
    end if;
  end loop;

  update public.tasks
     set approved_at = now()
   where id = v_task.id
     and approved_at is null;
end;
$$;

create or replace function public.award_task_points_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() = 0 then
    raise exception 'award_task_points_trigger may only run as a trigger'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    perform public.award_task_points(new.id);
    return new;
  end if;

  if new.kanban_column_id is distinct from old.kanban_column_id
     or new.is_archive is distinct from old.is_archive
     or new.codev_id is distinct from old.codev_id
     or new.points is distinct from old.points
     or new.sidekick_ids is distinct from old.sidekick_ids
     or new.skill_category_id is distinct from old.skill_category_id then
    perform public.award_task_points(new.id);
  end if;

  return new;
end;
$$;

drop trigger if exists award_task_points_on_completion on public.tasks;

create trigger award_task_points_on_completion
  after insert or update
  on public.tasks
  for each row
  execute function public.award_task_points_trigger();

revoke execute on function public.award_task_points(uuid) from public, anon;
revoke execute on function public.award_task_points_trigger() from public, anon;

grant execute on function public.award_task_points(uuid) to authenticated;
grant execute on function public.award_task_points_trigger() to authenticated;
