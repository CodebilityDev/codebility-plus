create or replace function public.award_task_points(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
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
         and sidekick_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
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
$function$;
