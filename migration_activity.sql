create table if not exists public.daily_activity (
    user_id uuid not null references auth.users(id) on delete cascade,
    date date not null,
    steps integer,
    kcal integer,
    hr integer,
    updated_at timestamptz not null default now(),
    primary key (user_id, date)
);
alter table public.daily_activity enable row level security;
drop policy if exists "own activity" on public.daily_activity;
create policy "own activity" on public.daily_activity for all to authenticated
    using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.daily_activity to authenticated;
