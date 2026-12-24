-- >>> 0001_initial_schema.sql
-- Smart Dining OS â€” Initial Multi-Tenant Schema & RLS
-- Every tenant table carries restaurant_id with Postgres Row Level Security.

create extension if not exists "pgcrypto";

-- 1. Restaurants & Settings
create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  city text not null default 'Jaipur',
  created_at timestamptz not null default now()
);

create table if not exists public.restaurant_settings (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  scan_timeout_minutes int not null default 10 check (scan_timeout_minutes > 0),
  alert_escalation_minutes int not null default 2 check (alert_escalation_minutes > 0),
  google_review_url text not null default '',
  updated_at timestamptz not null default now()
);

-- 2. Staff (waiter | admin) with hashed 4-digit PINs
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  role text not null check (role in ('waiter', 'admin')),
  email text,
  pin_hash text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_restaurant on public.staff(restaurant_id);

-- 3. Dining Tables & Long Random QR Tokens
create table if not exists public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_number int not null,
  label text not null,
  qr_token text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, table_number)
);

create index if not exists idx_dining_tables_restaurant on public.dining_tables(restaurant_id);
create index if not exists idx_dining_tables_token on public.dining_tables(qr_token);

-- 4. Table Sessions
create table if not exists public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.dining_tables(id) on delete cascade,
  state text not null check (
    state in (
      'empty',
      'scanned',
      'seated',
      'order_pending',
      'in_kitchen',
      'served',
      'bill_requested',
      'paid'
    )
  ),
  seated_by uuid references public.staff(id),
  scanned_at timestamptz not null default now(),
  started_at timestamptz not null default now(),
  closed_at timestamptz
);

create index if not exists idx_table_sessions_active
  on public.table_sessions(restaurant_id, table_id)
  where closed_at is null;

-- 5. Menu Categories & Items (veg boolean required!)
create table if not exists public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name_en text not null,
  name_hi text,
  sort_order int not null default 0,
  active boolean not null default true
);

create index if not exists idx_menu_categories_restaurant on public.menu_categories(restaurant_id);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid not null references public.menu_categories(id) on delete cascade,
  veg boolean not null,
  name_en text not null,
  name_hi text,
  subtitle_en text,
  subtitle_hi text,
  description text,
  photo_url text,
  tags text[] not null default '{}',
  spice_level text check (spice_level in ('mild', 'medium', 'spicy')),
  serves int check (serves > 0),
  is_signature boolean not null default false,
  -- Array of { name_en, name_hi, price_paise } when half/full options exist
  variants jsonb not null default '[]'::jsonb,
  price_paise int not null check (price_paise >= 0),
  available boolean not null default true,
  sort_order int not null default 0
);

create index if not exists idx_menu_items_restaurant on public.menu_items(restaurant_id, category_id);

-- 6. Add-on Options
create table if not exists public.addon_options (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid references public.menu_categories(id) on delete cascade,
  name_en text not null,
  name_hi text,
  price_paise int not null check (price_paise >= 0),
  active boolean not null default true
);

create index if not exists idx_addon_options_restaurant on public.addon_options(restaurant_id);

-- 7. Offers (v1 only: free_item_when_buy_x | percent_off_item_or_category)
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  type text not null check (type in ('free_item_when_buy_x', 'percent_off_item_or_category')),
  active boolean not null default true,
  start_at timestamptz not null,
  end_at timestamptz not null,
  trigger_menu_item_id uuid references public.menu_items(id) on delete set null,
  trigger_category_id uuid references public.menu_categories(id) on delete set null,
  buy_qty int,
  free_menu_item_id uuid references public.menu_items(id) on delete set null,
  free_qty int,
  target_menu_item_id uuid references public.menu_items(id) on delete set null,
  target_category_id uuid references public.menu_categories(id) on delete set null,
  percent_off int check (percent_off is null or (percent_off >= 1 and percent_off <= 100))
);

create index if not exists idx_offers_restaurant on public.offers(restaurant_id);

-- 8. Order Rounds & Order Items (with name & price snapshots)
create table if not exists public.order_rounds (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  session_id uuid not null references public.table_sessions(id) on delete cascade,
  round_no int not null check (round_no > 0),
  status text not null check (status in ('draft', 'pending', 'confirmed', 'served')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  served_at timestamptz,
  unique (session_id, round_no)
);

create index if not exists idx_order_rounds_session on public.order_rounds(session_id);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  round_id uuid not null references public.order_rounds(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id),
  name_snapshot text not null,
  price_paise_snapshot int not null check (price_paise_snapshot >= 0),
  addons_paise_snapshot int not null default 0 check (addons_paise_snapshot >= 0),
  addons_snapshot jsonb not null default '[]'::jsonb,
  qty int not null check (qty > 0),
  variant text,
  quick_requests text[] not null default '{}',
  notes text,
  added_by text not null check (added_by in ('guest', 'waiter')),
  guest_name text,
  staff_id uuid references public.staff(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_round on public.order_items(round_id);

-- 9. Staff Alerts, Audit Log, Print Jobs, Ratings
create table if not exists public.staff_alerts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.dining_tables(id) on delete cascade,
  session_id uuid references public.table_sessions(id) on delete cascade,
  type text not null check (type in ('scan', 'order_pending', 'ring', 'bill_requested')),
  claimed_by_staff_id uuid references public.staff(id),
  claimed_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_alerts_open
  on public.staff_alerts(restaurant_id, created_at desc)
  where resolved_at is null;

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  session_id uuid references public.table_sessions(id) on delete set null,
  actor_type text not null check (actor_type in ('guest', 'waiter', 'admin', 'system')),
  actor_id text,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_log_restaurant on public.audit_log(restaurant_id, created_at desc);

create table if not exists public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  session_id uuid not null references public.table_sessions(id) on delete cascade,
  round_id uuid not null references public.order_rounds(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'printed')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  printed_at timestamptz
);

create index if not exists idx_print_jobs_restaurant on public.print_jobs(restaurant_id, status);

create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  session_id uuid not null unique references public.table_sessions(id) on delete cascade,
  stars int not null check (stars >= 1 and stars <= 5),
  comment text,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security (Multi-Tenant Isolation)
-- ============================================================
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

-- Public read-only policies for guest menu & realtime session sync
-- (All writes go through server API routes that validate tableToken & restaurant_id)
create policy "Public read restaurants" on public.restaurants for select using (true);
create policy "Public read settings" on public.restaurant_settings for select using (true);
create policy "Public read menu categories" on public.menu_categories for select using (true);
create policy "Public read menu items" on public.menu_items for select using (true);
create policy "Public read addons" on public.addon_options for select using (true);
create policy "Public read offers" on public.offers for select using (true);
create policy "Realtime read sessions" on public.table_sessions for select using (true);
create policy "Realtime read rounds" on public.order_rounds for select using (true);
create policy "Realtime read items" on public.order_items for select using (true);

-- Staff, dining_tables (contains secret qr_token), staff_alerts, audit_log, print_jobs, ratings
-- have NO public anon policies; only service_role or authenticated tenant staff can access them.

-- Enable Supabase Realtime on live tables
alter publication supabase_realtime add table public.table_sessions;
alter publication supabase_realtime add table public.order_rounds;
alter publication supabase_realtime add table public.order_items;
alter publication supabase_realtime add table public.staff_alerts;


-- >>> 0002_admin_enhancements.sql
-- Stage 4: Admin Dashboard Enhancements & Realtime Menu Sync

-- 1. Restaurant logo & offer banner text
alter table public.restaurants
  add column if not exists logo_url text;

alter table public.offers
  add column if not exists banner_text text;

-- 2. Admin password hash on staff (for email + password login alongside Supabase Auth)
alter table public.staff
  add column if not exists password_hash text;

-- 3. Secure pgcrypto helpers for admin login and waiter PIN resets
create or replace function public.verify_admin_login(
  p_email text,
  p_password text
)
returns table (
  id uuid,
  restaurant_id uuid,
  name text,
  email text,
  restaurant_slug text,
  restaurant_name text
)
language sql
security definer
set search_path = public, extensions
as $$
  select
    s.id,
    s.restaurant_id,
    s.name,
    s.email,
    r.slug as restaurant_slug,
    r.name as restaurant_name
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where lower(s.email) = lower(trim(p_email))
    and s.role = 'admin'
    and s.active = true
    and s.password_hash is not null
    and s.password_hash = crypt(p_password, s.password_hash)
  limit 1;
$$;

create or replace function public.set_staff_pin(
  p_staff_id uuid,
  p_restaurant_id uuid,
  p_pin text
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  update public.staff
  set pin_hash = crypt(p_pin, gen_salt('bf'))
  where id = p_staff_id
    and restaurant_id = p_restaurant_id;
  return found;
end;
$$;

-- 4. Enable Realtime on menu, offers, restaurants, settings, tables, audit_log, ratings
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'menu_items',
    'menu_categories',
    'addon_options',
    'offers',
    'restaurants',
    'restaurant_settings',
    'dining_tables',
    'audit_log',
    'ratings'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;


-- >>> 0003_kot_print_jobs.sql
-- Stage 5: Kitchen Tickets (KOT) & Print Jobs Enhancements

-- 1. Expand print_jobs status to support 'failed' and 'manual_sent', plus reprint & failure metadata
alter table public.print_jobs
  drop constraint if exists print_jobs_status_check;

alter table public.print_jobs
  add constraint print_jobs_status_check
  check (status in ('queued', 'printed', 'failed', 'manual_sent'));

alter table public.print_jobs
  add column if not exists is_reprint boolean not null default false,
  add column if not exists error_message text,
  add column if not exists manual_sent_by uuid references public.staff(id),
  add column if not exists manual_sent_at timestamptz;

-- 2. Track counter print station heartbeat so waiter phones know if /station is offline
alter table public.restaurant_settings
  add column if not exists station_last_seen_at timestamptz;

-- 3. Secure pgcrypto helper for waiter 4-digit PIN login (/staff and /station)
create or replace function public.verify_staff_pin_login(
  p_restaurant_slug text,
  p_pin text
)
returns table (
  id uuid,
  restaurant_id uuid,
  name text,
  role text,
  restaurant_slug text,
  restaurant_name text
)
language sql
security definer
set search_path = public, extensions
as $$
  select
    s.id,
    s.restaurant_id,
    s.name,
    s.role,
    r.slug as restaurant_slug,
    r.name as restaurant_name
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where lower(r.slug) = lower(trim(p_restaurant_slug))
    and s.active = true
    and s.pin_hash is not null
    and s.pin_hash = crypt(p_pin, s.pin_hash)
  limit 1;
$$;

-- 4. Enable Realtime on print_jobs so /station and /staff update immediately
do $$
begin
  alter publication supabase_realtime add table public.print_jobs;
exception
  when duplicate_object then null;
end $$;


-- >>> 0004_hardening_table_pin_and_rls.sql
-- Stage 6: Hardening, Optional Table PIN, and RLS Verification

alter table public.restaurant_settings
  add column if not exists require_table_pin boolean not null default false;

alter table public.table_sessions
  add column if not exists table_pin text;


-- >>> 0005_rls_lockdown.sql
-- Group 1 (Item 6): Strict RLS lockdown for anon role & private guest updates
-- Remove every `using (true)` / `with check (true)` policy for anon/public on ALL tables.
-- All guest reads/writes go through server API routes & signed-token SSE endpoints.

drop policy if exists "Public read restaurants" on public.restaurants;
drop policy if exists "Public read settings" on public.restaurant_settings;
drop policy if exists "Public read menu categories" on public.menu_categories;
drop policy if exists "Public read menu items" on public.menu_items;
drop policy if exists "Public read addons" on public.addon_options;
drop policy if exists "Public read offers" on public.offers;
drop policy if exists "Realtime read sessions" on public.table_sessions;
drop policy if exists "Realtime read rounds" on public.order_rounds;
drop policy if exists "Realtime read items" on public.order_items;

-- Ensure RLS is enabled on all 15 tables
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

-- Explicitly revoke direct anon table privileges across all public tables
revoke all on all tables in schema public from anon;


-- >>> 0006_order_rounds_cancel_and_status.sql
-- Group 2 (Items 1-3): Support cancelling pending rounds with reason and tracking cancellation metadata

alter table public.order_rounds
  drop constraint if exists order_rounds_status_check;

alter table public.order_rounds
  add constraint order_rounds_status_check
  check (status in ('draft', 'pending', 'confirmed', 'served', 'cancelled'));

alter table public.order_rounds
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text,
  add column if not exists cancelled_by text;


-- >>> 0007_void_print_jobs.sql
-- Group 3 (Items 4-5): Support VOID print jobs on post-print item removal/reduction

alter table public.print_jobs
  add column if not exists job_type text not null default 'kot'
  check (job_type in ('kot', 'void'));


-- >>> 0008_staff_pin_uniqueness.sql
-- Group 4 (Item 7): Enforce unique 4-digit staff PINs per restaurant

create or replace function public.set_staff_pin(
  p_staff_id uuid,
  p_restaurant_id uuid,
  p_pin text
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if exists (
    select 1
    from public.staff s
    where s.restaurant_id = p_restaurant_id
      and s.id <> p_staff_id
      and s.pin_hash is not null
      and s.pin_hash = crypt(p_pin, s.pin_hash)
  ) then
    raise exception 'PIN already in use by another staff member in this restaurant'
      using errcode = '23505';
  end if;

  update public.staff
  set pin_hash = crypt(p_pin, gen_salt('bf'))
  where id = p_staff_id
    and restaurant_id = p_restaurant_id;
  return found;
end;
$$;


-- >>> 0009_restaurant_onboarding.sql
-- Onboarding helper: atomically creates a restaurant, default settings, and first admin account.
-- Restricted to service_role only (called from server-side /api/admin/setup).

create or replace function public.create_restaurant_with_admin(
  p_name text,
  p_slug text,
  p_city text,
  p_admin_name text,
  p_admin_email text,
  p_admin_password text
)
returns table (
  restaurant_id uuid,
  restaurant_slug text,
  restaurant_name text,
  staff_id uuid,
  admin_name text,
  admin_email text
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rest_id uuid;
  v_staff_id uuid;
  v_clean_slug text := lower(trim(p_slug));
  v_clean_email text := lower(trim(p_admin_email));
begin
  insert into public.restaurants (slug, name, city)
  values (v_clean_slug, trim(p_name), nullif(trim(coalesce(p_city, '')), ''))
  returning id into v_rest_id;

  insert into public.restaurant_settings (restaurant_id)
  values (v_rest_id);

  insert into public.staff (
    restaurant_id,
    name,
    role,
    email,
    password_hash,
    active
  )
  values (
    v_rest_id,
    trim(p_admin_name),
    'admin',
    v_clean_email,
    crypt(p_admin_password, gen_salt('bf')),
    true
  )
  returning id into v_staff_id;

  return query
  select
    v_rest_id,
    v_clean_slug,
    trim(p_name),
    v_staff_id,
    trim(p_admin_name),
    v_clean_email;
end;
$$;

revoke all on function public.create_restaurant_with_admin(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_restaurant_with_admin(text, text, text, text, text, text) to service_role;


-- Add optional kitchen_mode to restaurant_settings so restaurants without a thermal printer
-- can run purely on a live Counter/Kitchen screen without print-failure warnings.

alter table public.restaurant_settings
  add column if not exists kitchen_mode text not null default 'screen_only'
  check (kitchen_mode in ('screen_only', 'thermal_printer'));


-- >>> 0011_games_arcade.sql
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

alter table public.player_profiles enable row level security;
alter table public.player_game_progress enable row level security;

revoke all on public.player_profiles from anon, public;
revoke all on public.player_game_progress from anon, public;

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



-- >>> 0012_cafe_kitchen_queue_and_speed.sql
alter table public.restaurant_settings
  add column if not exists service_mode text not null default 'waiter'
  check (service_mode in ('waiter', 'cafe_direct'));

alter table public.restaurant_settings
  add column if not exists kitchen_queue_eta_enabled boolean not null default false;

alter table public.menu_items
  add column if not exists prep_time_minutes int not null default 10
  check (prep_time_minutes >= 1 and prep_time_minutes <= 180);

alter table public.order_items
  add column if not exists prep_time_minutes_snapshot int not null default 10
  check (prep_time_minutes_snapshot >= 1 and prep_time_minutes_snapshot <= 180);

create index if not exists idx_table_sessions_rest_state_open
  on public.table_sessions(restaurant_id, state)
  where closed_at is null;

create index if not exists idx_order_rounds_rest_session_status
  on public.order_rounds(restaurant_id, session_id, status);

create index if not exists idx_order_rounds_rest_confirmed
  on public.order_rounds(restaurant_id, confirmed_at)
  where status = 'confirmed';

create index if not exists idx_order_items_rest_round_created
  on public.order_items(restaurant_id, round_id, created_at);

create index if not exists idx_print_jobs_rest_session_created
  on public.print_jobs(restaurant_id, session_id, created_at desc);

NOTIFY pgrst, 'reload schema';
