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
