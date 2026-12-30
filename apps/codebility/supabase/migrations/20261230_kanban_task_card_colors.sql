alter table public.tasks
  add column if not exists card_color text not null default 'default';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tasks_card_color_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_card_color_check
      check (card_color in ('default', 'blue', 'violet', 'teal', 'amber', 'rose'));
  end if;
end
$$;
