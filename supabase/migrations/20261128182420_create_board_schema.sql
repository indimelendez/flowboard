-- Flowboard: one shared board with no sign-in. Every visitor uses the anon role.

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (name = btrim(name) and char_length(name) between 1 and 100),
  created_at timestamptz not null default clock_timestamp()
);

-- "Billing" and "billing" are the same category.
create unique index categories_name_lower_key on public.categories (lower(name));

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  title text not null
    check (btrim(title) <> '' and char_length(title) <= 500),
  assignee text not null
    check (btrim(assignee) <> '' and char_length(assignee) <= 200),
  priority text not null
    check (priority in ('High', 'Medium', 'Low')),
  due_date date not null
    check (due_date between date '0001-01-01' and date '9999-12-31'),
  column_id text not null default 'backlog'
    check (column_id in ('backlog', 'in-progress', 'in-review', 'done')),
  category_id uuid references public.categories (id) on delete set null,
  -- Sort order within a column. clock_timestamp() keeps rows in one batch insert distinct.
  positioned_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default now()
);

create index cards_category_id_idx on public.cards (category_id);

-- A card moved to another column goes to the bottom of it.
create function public.set_card_position()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.positioned_at := clock_timestamp();
  return new;
end;
$$;

revoke execute on function public.set_card_position() from public, anon, authenticated;

create trigger cards_set_position
  before update of column_id on public.cards
  for each row
  when (old.column_id is distinct from new.column_id)
  execute function public.set_card_position();

-- Remove default privileges (including TRUNCATE), then grant only what the app uses.
revoke all on table public.categories, public.cards from public, anon, authenticated;

grant select on table public.categories to anon;
grant insert (id, name) on table public.categories to anon;

grant select, delete on table public.cards to anon;
grant insert (id, title, assignee, priority, due_date, column_id, category_id)
  on table public.cards to anon;
grant update (title, assignee, priority, due_date, column_id, category_id)
  on table public.cards to anon;

alter table public.categories enable row level security;
alter table public.cards enable row level security;

-- Deliberately open: the board is public by design.
create policy "Anyone can read categories" on public.categories
  for select to anon using (true);
create policy "Anyone can add categories" on public.categories
  for insert to anon with check (true);

create policy "Anyone can read cards" on public.cards
  for select to anon using (true);
create policy "Anyone can add cards" on public.cards
  for insert to anon with check (true);
create policy "Anyone can edit cards" on public.cards
  for update to anon using (true) with check (true);
create policy "Anyone can delete cards" on public.cards
  for delete to anon using (true);

-- Live updates.
alter publication supabase_realtime add table public.cards, public.categories;
