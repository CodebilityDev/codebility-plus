create table if not exists public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  codev_id uuid not null unique references public.codev (id) on delete cascade,
  summary text,
  summary_through timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assistant_messages (
  id text primary key,
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  parts jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.assistant_rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.assistant_rate_limits enable row level security;

revoke all on table public.assistant_rate_limits from anon, authenticated;

grant select, insert, update on table public.assistant_conversations to authenticated;
grant select, insert, update on table public.assistant_messages to authenticated;

create policy assistant_conversations_select_own
  on public.assistant_conversations
  for select
  to authenticated
  using (auth.uid() = codev_id);

create policy assistant_conversations_insert_own
  on public.assistant_conversations
  for insert
  to authenticated
  with check (auth.uid() = codev_id);

create policy assistant_conversations_update_own
  on public.assistant_conversations
  for update
  to authenticated
  using (auth.uid() = codev_id)
  with check (auth.uid() = codev_id);

create policy assistant_messages_select_own
  on public.assistant_messages
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.assistant_conversations c
       where c.id = assistant_messages.conversation_id
         and c.codev_id = auth.uid()
    )
  );

create policy assistant_messages_insert_own
  on public.assistant_messages
  for insert
  to authenticated
  with check (
    exists (
      select 1
        from public.assistant_conversations c
       where c.id = assistant_messages.conversation_id
         and c.codev_id = auth.uid()
    )
  );

create policy assistant_messages_update_own
  on public.assistant_messages
  for update
  to authenticated
  using (
    exists (
      select 1
        from public.assistant_conversations c
       where c.id = assistant_messages.conversation_id
         and c.codev_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
        from public.assistant_conversations c
       where c.id = assistant_messages.conversation_id
         and c.codev_id = auth.uid()
    )
  );

create policy assistant_messages_delete_own
  on public.assistant_messages
  for delete
  to authenticated
  using (
    exists (
      select 1
        from public.assistant_conversations c
       where c.id = assistant_messages.conversation_id
         and c.codev_id = auth.uid()
    )
  );

create index if not exists assistant_messages_conversation_created_at_idx
  on public.assistant_messages (conversation_id, created_at desc);

create or replace function public.consume_assistant_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  remaining integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window_start timestamptz;
  v_reset_at timestamptz;
  v_count integer;
begin
  if p_key is null or p_key = '' or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds < 1 then
    raise exception 'invalid assistant rate limit input' using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );
  v_reset_at := v_window_start + p_window_seconds * interval '1 second';

  insert into public.assistant_rate_limits (key, window_start, count)
  values (p_key, v_window_start, 1)
  on conflict (key, window_start)
  do update set count = assistant_rate_limits.count + 1
  returning count into v_count;

  return query
    select v_count <= p_limit,
           greatest(p_limit - v_count, 0),
           v_reset_at;
end;
$$;

revoke execute on function public.consume_assistant_rate_limit(text, integer, integer)
  from public, anon, authenticated;

grant execute on function public.consume_assistant_rate_limit(text, integer, integer)
  to anon, authenticated;
