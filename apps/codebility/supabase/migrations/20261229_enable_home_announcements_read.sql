drop policy if exists announcements_select_authenticated on public.announcements;

create policy announcements_select_authenticated
  on public.announcements
  for select
  to authenticated
  using (true);

grant select on table public.announcements to authenticated;
