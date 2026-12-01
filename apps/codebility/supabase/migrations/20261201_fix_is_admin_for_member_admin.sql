create or replace function public.is_admin(user_id uuid default auth.uid())
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.codev c
    where c.id = user_id
      and c.role_id = 1
  );
$$;

grant execute on function public.is_admin(uuid) to authenticated;
