
-- =========================================================
-- MYFITNESS
-- Database schema + Row Level Security
-- =========================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------
-- 1. PROFILES
-- ---------------------------------------------------------

create table if not exists public.profiles (
    user_id uuid primary key references auth.users(id) on delete cascade,
    name text default '',
    height numeric(6,2),
    target_weight numeric(6,2),
    calorie_goal integer default 2200,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

alter table public.profiles
    add column if not exists name text default '',
    add column if not exists height numeric(6,2),
    add column if not exists target_weight numeric(6,2),
    add column if not exists calorie_goal integer default 2200,
    add column if not exists created_at timestamptz default now(),
    add column if not exists updated_at timestamptz default now();

create unique index if not exists profiles_user_id_uidx
    on public.profiles(user_id);

-- ---------------------------------------------------------
-- 2. MEASUREMENTS
-- ---------------------------------------------------------

create table if not exists public.measurements (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    date date not null default current_date,
    weight numeric(6,2),
    chest numeric(6,2),
    waist numeric(6,2),
    belly numeric(6,2),
    hips numeric(6,2),
    biceps numeric(6,2),
    thigh numeric(6,2),
    height numeric(6,2),
    notes text default '',
    created_at timestamptz default now()
);

alter table public.measurements
    add column if not exists user_id uuid references auth.users(id) on delete cascade,
    add column if not exists date date default current_date,
    add column if not exists weight numeric(6,2),
    add column if not exists chest numeric(6,2),
    add column if not exists waist numeric(6,2),
    add column if not exists belly numeric(6,2),
    add column if not exists hips numeric(6,2),
    add column if not exists biceps numeric(6,2),
    add column if not exists thigh numeric(6,2),
    add column if not exists height numeric(6,2),
    add column if not exists notes text default '',
    add column if not exists created_at timestamptz default now();

create unique index if not exists measurements_id_uidx
    on public.measurements(id);

create index if not exists measurements_user_date_idx
    on public.measurements(user_id, date desc);

-- ---------------------------------------------------------
-- 3. WORKOUTS
-- ---------------------------------------------------------

create table if not exists public.workouts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    date date not null default current_date,
    name text not null,
    notes text default '',
    exercises jsonb not null default '[]'::jsonb,
    created_at timestamptz default now()
);

alter table public.workouts
    add column if not exists user_id uuid references auth.users(id) on delete cascade,
    add column if not exists date date default current_date,
    add column if not exists name text default '',
    add column if not exists notes text default '',
    add column if not exists exercises jsonb default '[]'::jsonb,
    add column if not exists created_at timestamptz default now();

create unique index if not exists workouts_id_uidx
    on public.workouts(id);

create index if not exists workouts_user_date_idx
    on public.workouts(user_id, date desc);

-- ---------------------------------------------------------
-- 4. FOOD ENTRIES
-- ---------------------------------------------------------

create table if not exists public.food_entries (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    date date not null default current_date,
    meal text default 'Другое',
    name text not null,
    calories numeric(10,2) default 0,
    protein numeric(10,2) default 0,
    fat numeric(10,2) default 0,
    carbs numeric(10,2) default 0,
    created_at timestamptz default now()
);

alter table public.food_entries
    add column if not exists user_id uuid references auth.users(id) on delete cascade,
    add column if not exists date date default current_date,
    add column if not exists meal text default 'Другое',
    add column if not exists name text default '',
    add column if not exists calories numeric(10,2) default 0,
    add column if not exists protein numeric(10,2) default 0,
    add column if not exists fat numeric(10,2) default 0,
    add column if not exists carbs numeric(10,2) default 0,
    add column if not exists created_at timestamptz default now();

create unique index if not exists food_entries_id_uidx
    on public.food_entries(id);

create index if not exists food_entries_user_date_idx
    on public.food_entries(user_id, date desc);

-- ---------------------------------------------------------
-- 5. TRAINING PROGRAMS
-- ---------------------------------------------------------

create table if not exists public.training_programs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    name text not null,
    content jsonb not null default '{}'::jsonb,
    is_active boolean default false,
    created_at timestamptz default now()
);

alter table public.training_programs
    add column if not exists user_id uuid references auth.users(id) on delete cascade,
    add column if not exists name text default '',
    add column if not exists content jsonb default '{}'::jsonb,
    add column if not exists is_active boolean default false,
    add column if not exists created_at timestamptz default now();

create unique index if not exists training_programs_id_uidx
    on public.training_programs(id);

create index if not exists training_programs_user_idx
    on public.training_programs(user_id);

-- ---------------------------------------------------------
-- 6. ROW LEVEL SECURITY
-- ---------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.measurements enable row level security;
alter table public.workouts enable row level security;
alter table public.food_entries enable row level security;
alter table public.training_programs enable row level security;

-- PROFILES

drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;

create policy "Users can view own profile"
on public.profiles for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert own profile"
on public.profiles for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Users can update own profile"
on public.profiles for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- MEASUREMENTS

drop policy if exists "Users manage own measurements" on public.measurements;
drop policy if exists "Users can view own measurements" on public.measurements;
drop policy if exists "Users can insert own measurements" on public.measurements;
drop policy if exists "Users can update own measurements" on public.measurements;
drop policy if exists "Users can delete own measurements" on public.measurements;

create policy "Users can view own measurements"
on public.measurements for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert own measurements"
on public.measurements for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Users can update own measurements"
on public.measurements for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own measurements"
on public.measurements for delete
to authenticated
using (auth.uid() = user_id);

-- WORKOUTS

drop policy if exists "Users manage own workouts" on public.workouts;
drop policy if exists "Users can view own workouts" on public.workouts;
drop policy if exists "Users can insert own workouts" on public.workouts;
drop policy if exists "Users can update own workouts" on public.workouts;
drop policy if exists "Users can delete own workouts" on public.workouts;

create policy "Users can view own workouts"
on public.workouts for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert own workouts"
on public.workouts for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Users can update own workouts"
on public.workouts for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own workouts"
on public.workouts for delete
to authenticated
using (auth.uid() = user_id);

-- FOOD ENTRIES

drop policy if exists "Users manage own food entries" on public.food_entries;
drop policy if exists "Users can view own food entries" on public.food_entries;
drop policy if exists "Users can insert own food entries" on public.food_entries;
drop policy if exists "Users can update own food entries" on public.food_entries;
drop policy if exists "Users can delete own food entries" on public.food_entries;

create policy "Users can view own food entries"
on public.food_entries for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert own food entries"
on public.food_entries for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Users can update own food entries"
on public.food_entries for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own food entries"
on public.food_entries for delete
to authenticated
using (auth.uid() = user_id);

-- TRAINING PROGRAMS

drop policy if exists "Users manage own programs" on public.training_programs;
drop policy if exists "Users can view own programs" on public.training_programs;
drop policy if exists "Users can insert own programs" on public.training_programs;
drop policy if exists "Users can update own programs" on public.training_programs;
drop policy if exists "Users can delete own programs" on public.training_programs;

create policy "Users can view own programs"
on public.training_programs for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert own programs"
on public.training_programs for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Users can update own programs"
on public.training_programs for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own programs"
on public.training_programs for delete
to authenticated
using (auth.uid() = user_id);

-- ---------------------------------------------------------
-- 7. PERMISSIONS
-- ---------------------------------------------------------

grant usage on schema public to authenticated;

grant select, insert, update, delete
on public.profiles,
   public.measurements,
   public.workouts,
   public.food_entries,
   public.training_programs
to authenticated;

-- =========================================================
-- END OF MYFITNESS SCHEMA
-- =========================================================
