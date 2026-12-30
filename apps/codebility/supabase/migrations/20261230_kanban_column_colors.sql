alter table public.kanban_columns
  add column if not exists color text not null default 'default';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'kanban_columns_color_check'
      and conrelid = 'public.kanban_columns'::regclass
  ) then
    alter table public.kanban_columns
      add constraint kanban_columns_color_check
      check (color in ('default', 'blue', 'violet', 'teal', 'amber', 'rose'));
  end if;
end
$$;
