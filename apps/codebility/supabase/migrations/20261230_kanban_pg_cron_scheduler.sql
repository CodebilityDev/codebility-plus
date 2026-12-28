do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute 'create extension pg_cron with schema pg_catalog';
  end if;
end
$$;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create or replace function public.kanban_process_queue(
  p_max_commands integer default 10,
  p_visibility_timeout_seconds integer default 60,
  p_max_reads integer default 5
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_max_commands, 10), 100));
  v_processed integer := 0;
  v_outcome jsonb;
  v_index integer;
begin
  for v_index in 1..v_limit loop
    v_outcome := public.kanban_process_next_command(
      greatest(1, coalesce(p_visibility_timeout_seconds, 60)),
      greatest(1, coalesce(p_max_reads, 5))
    );

    exit when v_outcome ->> 'status' = 'idle';

    v_processed := v_processed + 1;
  end loop;

  return v_processed;
end;
$$;

revoke all on function public.kanban_process_queue(integer, integer, integer)
  from public, anon, authenticated, service_role;

do $$
begin
  perform cron.schedule(
    'kanban-commands-processor',
    '1 second',
    'select public.kanban_process_queue(10, 60, 5)'
  );

  perform cron.schedule(
    'kanban-cron-history-cleanup',
    '15 * * * *',
    'delete from cron.job_run_details where start_time < now() - interval ''3 days'''
  );
end
$$;