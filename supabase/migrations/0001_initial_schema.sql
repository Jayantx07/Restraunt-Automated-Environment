-- Smart Dining OS — Initial Multi-Tenant Schema & RLS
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
