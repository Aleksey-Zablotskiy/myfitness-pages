-- MyFitness: private single-user schema starter.
-- Run in Supabase SQL Editor. This creates tables owned by authenticated users.
-- The app's cloud sync/auth flow is intentionally not enabled until this schema is applied
-- and a sign-in method is configured.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  height_cm numeric(5,1),
  target_weight_kg numeric(5,1),
  birth_date date,
  sex text check (sex in ('male','female','')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5,2),
  height_cm numeric(5,1),
  chest_cm numeric(5,1),
  waist_cm numeric(5,1),
  abdomen_cm numeric(5,1),
  hips_cm numeric(5,1),
  biceps_cm numeric(5,1),
  thigh_cm numeric(5,1),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  performed_on date not null,
  title text not null,
  completed boolean not null default false,
  duration_minutes integer,
  notes text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.food_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  eaten_on date not null,
  title text not null,
  calories integer not null default 0,
  protein_g numeric(6,1),
  fat_g numeric(6,1),
  carbs_g numeric(6,1),
  created_at timestamptz not null default now()
);

create table if not exists public.training_programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  version integer not null default 1,
  active boolean not null default true,
  program jsonb not null default '{"days":[]}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.measurements enable row level security;
alter table public.workouts enable row level security;
alter table public.food_entries enable row level security;
alter table public.training_programs enable row level security;

create policy "profiles_select_own" on public.profiles for select to authenticated using (auth.uid() = user_id);
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (auth.uid() = user_id);
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "measurements_all_own" on public.measurements for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "workouts_all_own" on public.workouts for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "food_entries_all_own" on public.food_entries for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "training_programs_all_own" on public.training_programs for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists measurements_user_date_idx on public.measurements(user_id, measured_on desc);
create index if not exists workouts_user_date_idx on public.workouts(user_id, performed_on desc);
create index if not exists food_user_date_idx on public.food_entries(user_id, eaten_on desc);
create index if not exists programs_user_active_idx on public.training_programs(user_id, active);
