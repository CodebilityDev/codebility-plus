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
      if tg_op = 'UPDATE'
         and old.board_id is not distinct from v_board_id
         and new.sprint_id is null then
        new.sprint_id := old.sprint_id;
      else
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
  end if;

  return new;
end;
$$;
