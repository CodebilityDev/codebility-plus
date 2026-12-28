create or replace function public.kanban_is_uuid(p_value jsonb)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select
    p_value is not null
    and jsonb_typeof(p_value) = 'string'
    and (p_value #>> '{}') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
$$;

create or replace function public.kanban_validate_task_fields(p_payload jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_value jsonb;
  v_element jsonb;
  v_points numeric;
begin
  foreach v_key in array array[
    'description',
    'priority',
    'difficulty',
    'points',
    'type',
    'skillCategoryId',
    'deadline',
    'codevId',
    'sidekickIds'
  ] loop
    if not (p_payload ? v_key) then
      continue;
    end if;

    v_value := p_payload -> v_key;

    if v_key = any(array['description', 'priority', 'difficulty', 'type']) then
      if jsonb_typeof(v_value) <> 'string' then
        return format('payload.%s: Expected string', v_key);
      end if;
    elsif v_key = 'points' then
      if jsonb_typeof(v_value) <> 'number' then
        return 'payload.points: Expected number';
      end if;
      begin
        v_points := (v_value #>> '{}')::numeric;
      exception
        when others then
          return 'payload.points: Expected integer';
      end;
      if v_points < 0 or v_points <> trunc(v_points) then
        return 'payload.points: Expected non-negative integer';
      end if;
    elsif v_key = any(array['skillCategoryId', 'deadline', 'codevId']) then
      if jsonb_typeof(v_value) <> 'string' then
        return format('payload.%s: Expected string', v_key);
      end if;
      if length(v_value #>> '{}') < 1 then
        return format('payload.%s: String must contain at least 1 character(s)', v_key);
      end if;
    elsif v_key = 'sidekickIds' then
      if jsonb_typeof(v_value) <> 'array' then
        return 'payload.sidekickIds: Expected array';
      end if;
      for v_element in select value from jsonb_array_elements(v_value) loop
        if jsonb_typeof(v_element) <> 'string' or length(v_element #>> '{}') < 1 then
          return 'payload.sidekickIds: Each element must be a non-empty string';
        end if;
      end loop;
    end if;
  end loop;

  return null;
end;
$$;

create or replace function public.kanban_task_field_columns(p_payload jsonb)
returns table (column_name text, value_sql text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_keys text[] := array[
    'description',
    'priority',
    'difficulty',
    'points',
    'type',
    'skillCategoryId',
    'deadline',
    'codevId',
    'sidekickIds'
  ];
  v_columns text[] := array[
    'description',
    'priority',
    'difficulty',
    'points',
    'type',
    'skill_category_id',
    'deadline',
    'codev_id',
    'sidekick_ids'
  ];
  v_index integer;
  v_value jsonb;
begin
  for v_index in 1..array_length(v_keys, 1) loop
    if not (p_payload ? v_keys[v_index]) then
      continue;
    end if;

    v_value := p_payload -> v_keys[v_index];
    column_name := v_columns[v_index];

    if v_keys[v_index] = 'deadline' then
      value_sql := format('%L::date', v_value #>> '{}');
    elsif v_keys[v_index] = any(array['skillCategoryId', 'codevId']) then
      value_sql := format('%L::uuid', v_value #>> '{}');
    elsif v_keys[v_index] = 'sidekickIds' then
      value_sql := format('ARRAY(SELECT jsonb_array_elements_text(%L::jsonb)::uuid)', v_value::text);
    elsif v_keys[v_index] = 'points' then
      value_sql := format('(%L::numeric)::integer', v_value #>> '{}');
    else
      value_sql := quote_literal(v_value #>> '{}');
    end if;

    return next;
  end loop;
end;
$$;

create or replace function public.kanban_validate_command(p_raw jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message jsonb;
  v_command_id text;
  v_board_id text;
  v_type text;
  v_payload jsonb;
  v_moves jsonb;
  v_move jsonb;
  v_title text;
  v_name text;
  v_error text;
begin
  if p_raw is null then
    return jsonb_build_object('ok', false, 'error', 'Message is not valid JSON.');
  end if;

  if jsonb_typeof(p_raw) = 'string' then
    begin
      v_message := (p_raw #>> '{}')::jsonb;
    exception
      when others then
        return jsonb_build_object('ok', false, 'error', 'Message is not valid JSON.');
    end;
  else
    v_message := p_raw;
  end if;

  if v_message is null or jsonb_typeof(v_message) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'Message must be a JSON object.');
  end if;

  if not (v_message ? 'commandId') then
    return jsonb_build_object('ok', false, 'error', 'commandId: Required');
  end if;
  if not public.kanban_is_uuid(v_message -> 'commandId') then
    return jsonb_build_object('ok', false, 'error', 'commandId: Invalid uuid');
  end if;

  if not (v_message ? 'boardId') then
    return jsonb_build_object('ok', false, 'error', 'boardId: Required');
  end if;
  if not public.kanban_is_uuid(v_message -> 'boardId') then
    return jsonb_build_object('ok', false, 'error', 'boardId: Invalid uuid');
  end if;

  if not (v_message ? 'type') then
    return jsonb_build_object('ok', false, 'error', 'type: Required');
  end if;
  if jsonb_typeof(v_message -> 'type') <> 'string' then
    return jsonb_build_object('ok', false, 'error', 'type: Expected string');
  end if;
  v_type := v_message ->> 'type';
  if v_type not in (
    'moveTasks',
    'createTask',
    'updateTask',
    'deleteTask',
    'createColumn',
    'updateColumn',
    'deleteColumn'
  ) then
    return jsonb_build_object('ok', false, 'error', 'type: Invalid command type');
  end if;

  if not (v_message ? 'actorId') then
    return jsonb_build_object('ok', false, 'error', 'actorId: Required');
  end if;
  if jsonb_typeof(v_message -> 'actorId') <> 'string' then
    return jsonb_build_object('ok', false, 'error', 'actorId: Expected string');
  end if;
  if length(v_message ->> 'actorId') < 1 then
    return jsonb_build_object('ok', false, 'error', 'actorId: String must contain at least 1 character(s)');
  end if;

  if not (v_message ? 'payload') then
    return jsonb_build_object('ok', false, 'error', 'payload: Required');
  end if;
  if jsonb_typeof(v_message -> 'payload') <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'payload: Expected object');
  end if;
  v_payload := v_message -> 'payload';

  v_command_id := v_message ->> 'commandId';
  v_board_id := v_message ->> 'boardId';

  if v_type = 'moveTasks' then
    if not (v_payload ? 'moves') then
      return jsonb_build_object('ok', false, 'error', 'payload.moves: Required');
    end if;
    if jsonb_typeof(v_payload -> 'moves') <> 'array' then
      return jsonb_build_object('ok', false, 'error', 'payload.moves: Expected array');
    end if;
    v_moves := v_payload -> 'moves';
    if jsonb_array_length(v_moves) < 1 then
      return jsonb_build_object('ok', false, 'error', 'payload.moves: Array must contain at least 1 element(s)');
    end if;
    if jsonb_array_length(v_moves) > 100 then
      return jsonb_build_object('ok', false, 'error', 'payload.moves: Array must contain at most 100 element(s)');
    end if;

    for v_move in select value from jsonb_array_elements(v_moves) loop
      if jsonb_typeof(v_move) <> 'object' then
        return jsonb_build_object('ok', false, 'error', 'payload.moves: Expected object');
      end if;
      if not public.kanban_is_uuid(v_move -> 'taskId') then
        return jsonb_build_object('ok', false, 'error', 'payload.moves.taskId: Invalid uuid');
      end if;
      if not public.kanban_is_uuid(v_move -> 'toColumnId') then
        return jsonb_build_object('ok', false, 'error', 'payload.moves.toColumnId: Invalid uuid');
      end if;
      if not (v_move ? 'beforeTaskId') then
        return jsonb_build_object('ok', false, 'error', 'payload.moves.beforeTaskId: Required');
      end if;
      if jsonb_typeof(v_move -> 'beforeTaskId') <> 'null' and not public.kanban_is_uuid(v_move -> 'beforeTaskId') then
        return jsonb_build_object('ok', false, 'error', 'payload.moves.beforeTaskId: Invalid uuid');
      end if;
      if not (v_move ? 'afterTaskId') then
        return jsonb_build_object('ok', false, 'error', 'payload.moves.afterTaskId: Required');
      end if;
      if jsonb_typeof(v_move -> 'afterTaskId') <> 'null' and not public.kanban_is_uuid(v_move -> 'afterTaskId') then
        return jsonb_build_object('ok', false, 'error', 'payload.moves.afterTaskId: Invalid uuid');
      end if;
    end loop;

  elsif v_type = 'createTask' then
    if not public.kanban_is_uuid(v_payload -> 'taskId') then
      return jsonb_build_object('ok', false, 'error', 'payload.taskId: Invalid uuid');
    end if;
    if not public.kanban_is_uuid(v_payload -> 'columnId') then
      return jsonb_build_object('ok', false, 'error', 'payload.columnId: Invalid uuid');
    end if;
    if not (v_payload ? 'title') then
      return jsonb_build_object('ok', false, 'error', 'payload.title: Required');
    end if;
    if jsonb_typeof(v_payload -> 'title') <> 'string' then
      return jsonb_build_object('ok', false, 'error', 'payload.title: Expected string');
    end if;
    v_title := btrim(v_payload ->> 'title', E' \t\n\r\f\v');
    if length(v_title) < 1 then
      return jsonb_build_object('ok', false, 'error', 'payload.title: String must contain at least 1 character(s)');
    end if;
    v_error := public.kanban_validate_task_fields(v_payload);
    if v_error is not null then
      return jsonb_build_object('ok', false, 'error', v_error);
    end if;
    v_payload := jsonb_set(v_payload, '{title}', to_jsonb(v_title), true);

  elsif v_type = 'updateTask' then
    if not public.kanban_is_uuid(v_payload -> 'taskId') then
      return jsonb_build_object('ok', false, 'error', 'payload.taskId: Invalid uuid');
    end if;
    if v_payload ? 'title' then
      if jsonb_typeof(v_payload -> 'title') <> 'string' then
        return jsonb_build_object('ok', false, 'error', 'payload.title: Expected string');
      end if;
      v_title := btrim(v_payload ->> 'title', E' \t\n\r\f\v');
      if length(v_title) < 1 then
        return jsonb_build_object('ok', false, 'error', 'payload.title: String must contain at least 1 character(s)');
      end if;
      v_payload := jsonb_set(v_payload, '{title}', to_jsonb(v_title), true);
    end if;
    v_error := public.kanban_validate_task_fields(v_payload);
    if v_error is not null then
      return jsonb_build_object('ok', false, 'error', v_error);
    end if;

  elsif v_type = 'deleteTask' then
    if not public.kanban_is_uuid(v_payload -> 'taskId') then
      return jsonb_build_object('ok', false, 'error', 'payload.taskId: Invalid uuid');
    end if;

  elsif v_type = 'createColumn' then
    if not (v_payload ? 'name') then
      return jsonb_build_object('ok', false, 'error', 'payload.name: Required');
    end if;
    if jsonb_typeof(v_payload -> 'name') <> 'string' then
      return jsonb_build_object('ok', false, 'error', 'payload.name: Expected string');
    end if;
    v_name := btrim(v_payload ->> 'name', E' \t\n\r\f\v');
    if length(v_name) < 1 then
      return jsonb_build_object('ok', false, 'error', 'payload.name: String must contain at least 1 character(s)');
    end if;
    if length(v_name) > 60 then
      return jsonb_build_object('ok', false, 'error', 'payload.name: String must contain at most 60 character(s)');
    end if;
    v_payload := jsonb_set(v_payload, '{name}', to_jsonb(v_name), true);

  elsif v_type = 'updateColumn' then
    if not public.kanban_is_uuid(v_payload -> 'columnId') then
      return jsonb_build_object('ok', false, 'error', 'payload.columnId: Invalid uuid');
    end if;
    if not (v_payload ? 'name') then
      return jsonb_build_object('ok', false, 'error', 'payload.name: Required');
    end if;
    if jsonb_typeof(v_payload -> 'name') <> 'string' then
      return jsonb_build_object('ok', false, 'error', 'payload.name: Expected string');
    end if;
    v_name := btrim(v_payload ->> 'name', E' \t\n\r\f\v');
    if length(v_name) < 1 then
      return jsonb_build_object('ok', false, 'error', 'payload.name: String must contain at least 1 character(s)');
    end if;
    if length(v_name) > 60 then
      return jsonb_build_object('ok', false, 'error', 'payload.name: String must contain at most 60 character(s)');
    end if;
    v_payload := jsonb_set(v_payload, '{name}', to_jsonb(v_name), true);

  elsif v_type = 'deleteColumn' then
    if not public.kanban_is_uuid(v_payload -> 'columnId') then
      return jsonb_build_object('ok', false, 'error', 'payload.columnId: Invalid uuid');
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'commandId', v_command_id,
    'boardId', v_board_id,
    'type', v_type,
    'payload', v_payload
  );
end;
$$;

create or replace function public.kanban_resolve_index(
  p_ids uuid[],
  p_before_task_id uuid,
  p_after_task_id uuid
)
returns integer
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_index integer;
begin
  if p_after_task_id is not null then
    v_index := array_position(p_ids, p_after_task_id);
    if v_index is not null then
      return v_index - 1;
    end if;
  end if;

  if p_before_task_id is not null then
    v_index := array_position(p_ids, p_before_task_id);
    if v_index is not null then
      return v_index;
    end if;
  end if;

  return coalesce(array_length(p_ids, 1), 0);
end;
$$;

create or replace function public.kanban_apply_move_tasks(p_board_id uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_board_columns uuid[];
  v_move_task_ids uuid[];
  v_located_columns uuid[];
  v_affected_columns uuid[];
  v_columns jsonb := '{}'::jsonb;
  v_column_by_task jsonb := '{}'::jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_move jsonb;
  v_task uuid;
  v_to uuid;
  v_source_column text;
  v_source_tasks jsonb;
  v_dest jsonb;
  v_ids uuid[];
  v_target integer;
  v_prev numeric;
  v_next numeric;
  v_position numeric;
  v_renumber boolean;
  v_ordered uuid[];
  v_new_dest jsonb;
  v_task_row record;
  v_change record;
  v_col_key text;
  v_i integer;
begin
  select coalesce(array_agg(c.id), '{}'::uuid[])
    into v_board_columns
    from public.kanban_columns c
   where c.board_id = p_board_id;

  select coalesce(array_agg(distinct (m.value ->> 'taskId')::uuid), '{}'::uuid[])
    into v_move_task_ids
    from jsonb_array_elements(p_payload -> 'moves') as m(value);

  select coalesce(array_agg(distinct t.kanban_column_id), '{}'::uuid[])
    into v_located_columns
    from public.tasks t
    join public.kanban_columns c on c.id = t.kanban_column_id
   where t.id = any(v_move_task_ids)
     and c.board_id = p_board_id
     and t.is_archive = false;

  select coalesce(array_agg(distinct s.col), '{}'::uuid[])
    into v_affected_columns
    from (
      select (m.value ->> 'toColumnId')::uuid as col
        from jsonb_array_elements(p_payload -> 'moves') as m(value)
      union
      select unnest(v_located_columns)
    ) s;

  for v_move in select value from jsonb_array_elements(p_payload -> 'moves') loop
    v_to := (v_move ->> 'toColumnId')::uuid;
    if not (v_columns ? (v_to::text)) then
      v_columns := jsonb_set(v_columns, array[v_to::text], '[]'::jsonb, true);
    end if;
  end loop;

  for v_task_row in
    select t.id, t.kanban_column_id, t.position
      from public.tasks t
     where t.kanban_column_id = any(v_affected_columns)
       and t.is_archive = false
     order by t.position asc, t.id asc
  loop
    v_col_key := v_task_row.kanban_column_id::text;
    v_columns := jsonb_set(
      v_columns,
      array[v_col_key],
      coalesce(v_columns -> v_col_key, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object('id', v_task_row.id, 'position', v_task_row.position)),
      true
    );
    v_column_by_task := jsonb_set(
      v_column_by_task,
      array[v_task_row.id::text],
      to_jsonb(v_col_key),
      true
    );
  end loop;

  for v_move in select value from jsonb_array_elements(p_payload -> 'moves') loop
    v_to := (v_move ->> 'toColumnId')::uuid;
    v_task := (v_move ->> 'taskId')::uuid;

    if not (v_to = any(v_board_columns)) then
      raise exception using errcode = 'KB001',
        message = format('Column %s was not found on this board.', v_move ->> 'toColumnId');
    end if;

    if not (v_column_by_task ? (v_task::text)) then
      raise exception using errcode = 'KB001',
        message = format('Task %s was not found on this board.', v_move ->> 'taskId');
    end if;
  end loop;

  for v_move in select value from jsonb_array_elements(p_payload -> 'moves') loop
    v_task := (v_move ->> 'taskId')::uuid;
    v_to := (v_move ->> 'toColumnId')::uuid;

    v_source_column := v_column_by_task ->> (v_task::text);
    if v_source_column is not null then
      select coalesce(jsonb_agg(elem order by ord), '[]'::jsonb)
        into v_source_tasks
        from jsonb_array_elements(v_columns -> v_source_column) with ordinality as x(elem, ord)
       where elem ->> 'id' <> (v_task::text);
      v_columns := jsonb_set(v_columns, array[v_source_column], v_source_tasks, true);
      v_column_by_task := v_column_by_task - (v_task::text);
    end if;

    v_dest := v_columns -> (v_to::text);

    select coalesce(array_agg((elem ->> 'id')::uuid order by ord), '{}'::uuid[])
      into v_ids
      from jsonb_array_elements(v_dest) with ordinality as x(elem, ord);

    v_target := public.kanban_resolve_index(
      v_ids,
      (v_move ->> 'beforeTaskId')::uuid,
      (v_move ->> 'afterTaskId')::uuid
    );

    if v_target > 0 then
      v_prev := (v_dest -> (v_target - 1) ->> 'position')::numeric;
    else
      v_prev := null;
    end if;

    if v_target < jsonb_array_length(v_dest) then
      v_next := (v_dest -> v_target ->> 'position')::numeric;
    else
      v_next := null;
    end if;

    if v_prev is not null and v_next is not null then
      if v_next - v_prev <= 1 then
        v_renumber := true;
        v_position := null;
      else
        v_renumber := false;
        v_position := floor((v_prev + v_next) / 2);
      end if;
    elsif v_prev is not null then
      v_renumber := false;
      v_position := v_prev + 1000;
    elsif v_next is not null then
      v_renumber := false;
      v_position := v_next - 1000;
    else
      v_renumber := false;
      v_position := 1000;
    end if;

    if v_renumber then
      select array_agg(u.id order by u.ord)
        into v_ordered
        from (
          select v_task as id, v_target + 1 as ord
          union all
          select (elem ->> 'id')::uuid as id,
                 case when ord <= v_target then ord else ord + 1 end as ord
            from jsonb_array_elements(v_dest) with ordinality as x(elem, ord)
        ) u;

      select jsonb_agg(jsonb_build_object('id', u.id, 'position', u.ord * 1000) order by u.ord)
        into v_new_dest
        from unnest(v_ordered) with ordinality as u(id, ord);

      v_columns := jsonb_set(v_columns, array[v_to::text], v_new_dest, true);

      for v_i in 1..cardinality(v_ordered) loop
        v_column_by_task := jsonb_set(
          v_column_by_task,
          array[v_ordered[v_i]::text],
          to_jsonb(v_to::text),
          true
        );
        v_changes := jsonb_set(
          v_changes,
          array[v_ordered[v_i]::text],
          jsonb_build_object(
            'id', v_ordered[v_i],
            'columnId', v_to,
            'position', v_i * 1000
          ),
          true
        );
      end loop;
    else
      select coalesce(jsonb_agg(elem order by new_ord), '[]'::jsonb)
        into v_new_dest
        from (
          select jsonb_build_object('id', v_task, 'position', v_position) as elem,
                 v_target + 1 as new_ord
          union all
          select elem,
                 case when ord <= v_target then ord else ord + 1 end as new_ord
            from jsonb_array_elements(v_dest) with ordinality as x(elem, ord)
        ) s;

      v_columns := jsonb_set(v_columns, array[v_to::text], v_new_dest, true);
      v_column_by_task := jsonb_set(
        v_column_by_task,
        array[v_task::text],
        to_jsonb(v_to::text),
        true
      );
      v_changes := jsonb_set(
        v_changes,
        array[v_task::text],
        jsonb_build_object(
          'id', v_task,
          'columnId', v_to,
          'position', v_position
        ),
        true
      );
    end if;
  end loop;

  for v_change in
    select
      (e ->> 'id')::uuid as id,
      (e ->> 'columnId')::uuid as column_id,
      (e ->> 'position')::numeric as position
      from jsonb_each(v_changes) as x(k, e)
  loop
    update public.tasks
       set kanban_column_id = v_change.column_id,
           position = v_change.position,
           updated_at = (now() at time zone 'UTC')
     where id = v_change.id
       and exists (
         select 1
           from public.kanban_columns c
          where c.id = tasks.kanban_column_id
            and c.board_id = p_board_id
       );

    if not found then
      raise exception using errcode = 'KB001',
        message = format('Task %s was not found on this board.', v_change.id);
    end if;
  end loop;
end;
$$;

create or replace function public.kanban_apply_command(
  p_type text,
  p_board_id uuid,
  p_payload jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_task_id text;
  v_column_id text;
  v_name text;
  v_last numeric;
  v_position numeric;
  v_columns text;
  v_values text;
  v_field record;
  v_assign_columns text[];
  v_assign_values text[];
  v_set_sql text;
  v_updated uuid;
  v_deleted uuid;
begin
  if p_type = 'moveTasks' then
    perform public.kanban_apply_move_tasks(p_board_id, p_payload);
    return;
  end if;

  if p_type = 'createTask' then
    v_task_id := p_payload ->> 'taskId';
    v_column_id := p_payload ->> 'columnId';

    if not exists (
      select 1
        from public.kanban_columns c
       where c.id = v_column_id::uuid
         and c.board_id = p_board_id
    ) then
      raise exception using errcode = 'KB001',
        message = format('Column %s was not found on this board.', v_column_id);
    end if;

    if exists (select 1 from public.tasks t where t.id = v_task_id::uuid) then
      raise exception using errcode = 'KB001',
        message = format('Task %s already exists.', v_task_id);
    end if;

    select max(t.position)
      into v_last
      from public.tasks t
     where t.kanban_column_id = v_column_id::uuid;

    if v_last is null then
      v_position := 1000;
    else
      v_position := v_last + 1000;
    end if;

    v_columns := 'id, kanban_column_id, title, position';
    v_values := format(
      '%L::uuid, %L::uuid, %L, %s::numeric',
      v_task_id,
      v_column_id,
      p_payload ->> 'title',
      v_position
    );

    for v_field in
      select column_name, value_sql
        from public.kanban_task_field_columns(p_payload)
    loop
      v_columns := v_columns || ', ' || quote_ident(v_field.column_name);
      v_values := v_values || ', ' || v_field.value_sql;
    end loop;

    execute 'insert into public.tasks (' || v_columns || ') values (' || v_values || ')';
    return;
  end if;

  if p_type = 'updateTask' then
    v_task_id := p_payload ->> 'taskId';

    if not exists (
      select 1
        from public.tasks t
        join public.kanban_columns c on c.id = t.kanban_column_id
       where t.id = v_task_id::uuid
         and c.board_id = p_board_id
    ) then
      raise exception using errcode = 'KB001',
        message = format('Task %s was not found on this board.', v_task_id);
    end if;

    v_assign_columns := array[]::text[];
    v_assign_values := array[]::text[];

    if p_payload ? 'title' then
      v_assign_columns := array_append(v_assign_columns, 'title');
      v_assign_values := array_append(v_assign_values, quote_literal(p_payload ->> 'title'));
    end if;

    for v_field in
      select column_name, value_sql
        from public.kanban_task_field_columns(p_payload)
    loop
      v_assign_columns := array_append(v_assign_columns, v_field.column_name);
      v_assign_values := array_append(v_assign_values, v_field.value_sql);
    end loop;

    if cardinality(v_assign_columns) = 0 then
      return;
    end if;

    select string_agg(format('%I = %s', u.c, u.v), ', ')
      into v_set_sql
      from unnest(v_assign_columns, v_assign_values) as u(c, v);

    v_set_sql := v_set_sql || ', updated_at = (now() at time zone ''UTC'')';

    execute format(
      'update public.tasks set %s where id = %L::uuid and exists (select 1 from public.kanban_columns c where c.id = tasks.kanban_column_id and c.board_id = %L::uuid) returning id',
      v_set_sql,
      v_task_id,
      p_board_id
    ) into v_updated;

    if v_updated is null then
      raise exception using errcode = 'KB001',
        message = format('Task %s was not found on this board.', v_task_id);
    end if;
    return;
  end if;

  if p_type = 'deleteTask' then
    v_task_id := p_payload ->> 'taskId';

    delete from public.tasks t
     using public.kanban_columns c
     where t.id = v_task_id::uuid
       and c.id = t.kanban_column_id
       and c.board_id = p_board_id
    returning t.id into v_deleted;

    if v_deleted is null then
      raise exception using errcode = 'KB001',
        message = format('Task %s was not found on this board.', v_task_id);
    end if;
    return;
  end if;

  if p_type = 'createColumn' then
    v_name := p_payload ->> 'name';

    insert into public.kanban_columns (board_id, name, position)
    values (
      p_board_id,
      v_name,
      coalesce(
        (select max(c.position) from public.kanban_columns c where c.board_id = p_board_id),
        0
      ) + 1000
    );
    return;
  end if;

  if p_type = 'updateColumn' then
    v_column_id := p_payload ->> 'columnId';
    v_name := p_payload ->> 'name';

    update public.kanban_columns c
       set name = v_name
     where c.id = v_column_id::uuid
       and c.board_id = p_board_id
    returning c.id into v_updated;

    if v_updated is null then
      raise exception using errcode = 'KB001',
        message = format('Column %s was not found on this board.', v_column_id);
    end if;
    return;
  end if;

  if p_type = 'deleteColumn' then
    v_column_id := p_payload ->> 'columnId';

    if not exists (
      select 1
        from public.kanban_columns c
       where c.id = v_column_id::uuid
         and c.board_id = p_board_id
    ) then
      raise exception using errcode = 'KB001',
        message = format('Column %s was not found on this board.', v_column_id);
    end if;

    delete from public.tasks t
     where t.kanban_column_id = v_column_id::uuid;

    delete from public.kanban_columns c
     where c.id = v_column_id::uuid
       and c.board_id = p_board_id
    returning c.id into v_deleted;

    if v_deleted is null then
      raise exception using errcode = 'KB001',
        message = format('Column %s was not found on this board.', v_column_id);
    end if;
    return;
  end if;

  raise exception using errcode = 'KB001',
    message = format('Unknown command type %s.', p_type);
end;
$$;

create or replace function public.kanban_ack_message(p_msg_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pgmq.delete('kanban_commands'::text, p_msg_id);
  return null;
exception
  when others then
    return coalesce(nullif(sqlerrm, ''), 'Unknown error');
end;
$$;

create or replace function public.kanban_retrying(
  p_command_id uuid,
  p_board_id uuid,
  p_type text,
  p_error text,
  p_read_ct integer,
  p_max_reads integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  v_result := jsonb_build_object(
    'status', 'retrying',
    'error', coalesce(nullif(p_error, ''), 'Unknown error'),
    'readCt', p_read_ct,
    'maxReads', p_max_reads
  );

  if p_command_id is not null then
    v_result := v_result || jsonb_build_object('commandId', p_command_id);
  end if;

  if p_board_id is not null then
    v_result := v_result || jsonb_build_object('boardId', p_board_id);
  end if;

  if p_type is not null then
    v_result := v_result || jsonb_build_object('type', p_type);
  end if;

  return v_result;
end;
$$;

create or replace function public.kanban_process_next_command(
  p_visibility_timeout_seconds integer default 60,
  p_max_reads integer default 5
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_vt integer := coalesce(p_visibility_timeout_seconds, 60);
  v_max_reads integer := coalesce(p_max_reads, 5);
  v_msg_id bigint;
  v_read_ct integer;
  v_valid jsonb;
  v_command_id uuid;
  v_board_id uuid;
  v_type text;
  v_payload jsonb;
  v_board_revision integer;
  v_status text;
  v_error text;
  v_revision integer;
  v_ack_error text;
  v_unexpected_error text;
  v_phase text;
  v_recording boolean := false;
  v_exists boolean;
begin
  select r.msg_id, r.read_ct, r.message
    into v_row
    from pgmq.read('kanban_commands'::text, v_vt, 1) as r
   limit 1;

  if not found or v_row.msg_id is null then
    return jsonb_build_object('status', 'idle');
  end if;

  v_msg_id := v_row.msg_id;
  v_read_ct := v_row.read_ct;

  v_valid := public.kanban_validate_command(v_row.message);

  if not (v_valid ->> 'ok')::boolean then
    v_ack_error := public.kanban_ack_message(v_msg_id);
    if v_ack_error is not null then
      return public.kanban_retrying(null, null, null, v_ack_error, v_read_ct, v_max_reads);
    end if;
    return jsonb_build_object(
      'status', 'invalid',
      'msgId', v_msg_id::text,
      'error', v_valid ->> 'error'
    );
  end if;

  v_command_id := (v_valid ->> 'commandId')::uuid;
  v_board_id := (v_valid ->> 'boardId')::uuid;
  v_type := v_valid ->> 'type';
  v_payload := v_valid -> 'payload';

  begin
    select b.revision
      into v_board_revision
      from public.kanban_boards b
     where b.id = v_board_id
       for update;

    if not found then
      v_ack_error := public.kanban_ack_message(v_msg_id);
      if v_ack_error is not null then
        return public.kanban_retrying(
          v_command_id, v_board_id, v_type, v_ack_error, v_read_ct, v_max_reads
        );
      end if;
      return jsonb_build_object(
        'status', 'board_missing',
        'commandId', v_command_id,
        'boardId', v_board_id
      );
    end if;

    select true
      into v_exists
      from public.kanban_command_results r
     where r.command_id = v_command_id;

    if coalesce(v_exists, false) then
      v_ack_error := public.kanban_ack_message(v_msg_id);
      if v_ack_error is not null then
        return public.kanban_retrying(
          v_command_id, v_board_id, v_type, v_ack_error, v_read_ct, v_max_reads
        );
      end if;
      return jsonb_build_object(
        'status', 'duplicate',
        'commandId', v_command_id,
        'boardId', v_board_id
      );
    end if;

    if v_read_ct > v_max_reads then
      v_status := 'failed';
      v_error := format('Command failed after %s read attempts.', v_read_ct);
    else
      begin
        perform public.kanban_apply_command(v_type, v_board_id, v_payload);
        v_status := 'applied';
        v_error := null;
      exception
        when sqlstate 'KB001' then
          v_status := 'failed';
          v_error := sqlerrm;
        when others then
          v_phase := 'apply_error';
          v_unexpected_error := coalesce(nullif(sqlerrm, ''), 'Unknown error');
      end;
    end if;

    if v_phase is null then
      v_recording := true;
      v_revision := v_board_revision + 1;

      update public.kanban_boards b
         set revision = v_revision
       where b.id = v_board_id;

      insert into public.kanban_board_events (board_id, revision, command_id, type, status, error)
      values (v_board_id, v_revision, v_command_id, v_type, v_status, v_error);

      insert into public.kanban_command_results (command_id, board_id, status, error, revision)
      values (v_command_id, v_board_id, v_status, v_error, v_revision);
    end if;
  exception
    when others then
      if v_recording then
        v_phase := 'record_error';
      else
        v_phase := 'apply_error';
      end if;
      v_unexpected_error := coalesce(nullif(sqlerrm, ''), 'Unknown error');
  end;

  if v_phase is not null then
    if v_phase = 'record_error' then
      return public.kanban_retrying(
        v_command_id, v_board_id, v_type, v_unexpected_error, v_read_ct, v_max_reads
      );
    end if;

    if v_read_ct >= v_max_reads then
      begin
        select b.revision
          into v_board_revision
          from public.kanban_boards b
         where b.id = v_board_id
           for update;

        if not found then
          v_ack_error := public.kanban_ack_message(v_msg_id);
          if v_ack_error is not null then
            return public.kanban_retrying(
              v_command_id, v_board_id, v_type, v_ack_error, v_read_ct, v_max_reads
            );
          end if;
          return jsonb_build_object(
            'status', 'board_missing',
            'commandId', v_command_id,
            'boardId', v_board_id
          );
        end if;

        v_status := 'failed';
        v_error := v_unexpected_error;
        v_revision := v_board_revision + 1;

        update public.kanban_boards b
           set revision = v_revision
         where b.id = v_board_id;

        insert into public.kanban_board_events (board_id, revision, command_id, type, status, error)
        values (v_board_id, v_revision, v_command_id, v_type, 'failed', v_error);

        insert into public.kanban_command_results (command_id, board_id, status, error, revision)
        values (v_command_id, v_board_id, 'failed', v_error, v_revision);
      exception
        when others then
          return public.kanban_retrying(
            v_command_id,
            v_board_id,
            v_type,
            coalesce(nullif(sqlerrm, ''), 'Unknown error'),
            v_read_ct,
            v_max_reads
          );
      end;

      v_ack_error := public.kanban_ack_message(v_msg_id);
      if v_ack_error is not null then
        return public.kanban_retrying(
          v_command_id, v_board_id, v_type, v_ack_error, v_read_ct, v_max_reads
        );
      end if;

      return jsonb_build_object(
        'status', 'failed',
        'commandId', v_command_id,
        'boardId', v_board_id,
        'revision', v_revision,
        'error', v_error
      );
    end if;

    return public.kanban_retrying(
      v_command_id, v_board_id, v_type, v_unexpected_error, v_read_ct, v_max_reads
    );
  end if;

  v_ack_error := public.kanban_ack_message(v_msg_id);
  if v_ack_error is not null then
    return public.kanban_retrying(
      v_command_id, v_board_id, v_type, v_ack_error, v_read_ct, v_max_reads
    );
  end if;

  if v_status = 'failed' then
    return jsonb_build_object(
      'status', 'failed',
      'commandId', v_command_id,
      'boardId', v_board_id,
      'revision', v_revision,
      'error', coalesce(v_error, 'Command failed.')
    );
  end if;

  return jsonb_build_object(
    'status', 'applied',
    'commandId', v_command_id,
    'boardId', v_board_id,
    'revision', v_revision,
    'error', null
  );
end;
$$;

create or replace function public.kanban_enqueue_command(p_message jsonb)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select pgmq.send('kanban_commands'::text, p_message);
$$;

revoke all on function public.kanban_is_uuid(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.kanban_validate_task_fields(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.kanban_task_field_columns(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.kanban_validate_command(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.kanban_resolve_index(uuid[], uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.kanban_apply_move_tasks(uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.kanban_apply_command(text, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.kanban_ack_message(bigint) from public, anon, authenticated, service_role;
revoke all on function public.kanban_retrying(uuid, uuid, text, text, integer, integer) from public, anon, authenticated, service_role;

revoke all on function public.kanban_process_next_command(integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.kanban_process_next_command(integer, integer) to service_role;

revoke all on function public.kanban_enqueue_command(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.kanban_enqueue_command(jsonb) to service_role;
