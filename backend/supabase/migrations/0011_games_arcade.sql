-- 0011_games_arcade.sql
-- Phase 1: Games Arcade optional player profiles & progress persistence.
-- Strictly isolated from restaurant/staff tables via Postgres RLS (`auth.uid()`).

create table if not exists public.player_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  gamer_tag text not null unique,
  avatar_emoji text not null default '⚡',
  total_xp integer not null default 0 check (total_xp >= 0),
  created_at timestamptz not null default now(),
  constraint player_profiles_gamer_tag_len check (char_length(trim(gamer_tag)) between 2 and 24),
  constraint player_profiles_avatar_len check (char_length(trim(avatar_emoji)) between 1 and 16)
);

create unique index if not exists idx_player_profiles_gamer_tag_lower
  on public.player_profiles (lower(gamer_tag));

create table if not exists public.player_game_progress (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.player_profiles(id) on delete cascade,
  game_slug text not null,
  current_level integer not null default 1 check (current_level >= 1),
  highest_level integer not null default 1 check (highest_level >= 1),
  bosses_defeated integer not null default 0 check (bosses_defeated >= 0),
  wins integer not null default 0 check (wins >= 0),
  best_score integer not null default 0 check (best_score >= 0),
  updated_at timestamptz not null default now(),
  unique (player_id, game_slug)
);

create index if not exists idx_player_game_progress_player
  on public.player_game_progress (player_id, game_slug);

-- Enable strict Postgres RLS on player tables
alter table public.player_profiles enable row level security;
alter table public.player_game_progress enable row level security;

-- Anonymous guests cannot read/write player tables directly
revoke all on public.player_profiles from anon, public;
revoke all on public.player_game_progress from anon, public;

-- Authenticated gamers may only read/write their own rows
grant select, insert, update on public.player_profiles to authenticated;
grant select, insert, update on public.player_game_progress to authenticated;

drop policy if exists "Players read own profile" on public.player_profiles;
create policy "Players read own profile"
  on public.player_profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Players insert own profile" on public.player_profiles;
create policy "Players insert own profile"
  on public.player_profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Players update own profile" on public.player_profiles;
create policy "Players update own profile"
  on public.player_profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Players read own game progress" on public.player_game_progress;
create policy "Players read own game progress"
  on public.player_game_progress
  for select
  to authenticated
  using (auth.uid() = player_id);

drop policy if exists "Players insert own game progress" on public.player_game_progress;
create policy "Players insert own game progress"
  on public.player_game_progress
  for insert
  to authenticated
  with check (auth.uid() = player_id);

drop policy if exists "Players update own game progress" on public.player_game_progress;
create policy "Players update own game progress"
  on public.player_game_progress
  for update
  to authenticated
  using (auth.uid() = player_id)
  with check (auth.uid() = player_id);

-- Restaurant/staff tables remain RLS-protected with zero policies for non-staff
-- gamer accounts (so an authenticated gamer JWT reads 0 rows from every
-- restaurant/staff/order table without breaking server-role /admin access).
alter table public.restaurants enable row level security;
alter table public.restaurant_settings enable row level security;
alter table public.staff enable row level security;
alter table public.dining_tables enable row level security;
alter table public.table_sessions enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.addon_options enable row level security;
alter table public.offers enable row level security;
alter table public.order_rounds enable row level security;
alter table public.order_items enable row level security;
alter table public.staff_alerts enable row level security;
alter table public.audit_log enable row level security;
alter table public.print_jobs enable row level security;
alter table public.ratings enable row level security;

NOTIFY pgrst, 'reload schema';
