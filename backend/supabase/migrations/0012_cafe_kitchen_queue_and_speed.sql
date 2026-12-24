-- 0012_cafe_kitchen_queue_and_speed.sql
-- Adds Cafe Direct-to-Kitchen mode, Admin-toggled Kitchen Queue ETA,
-- per-dish prep time, and composite performance indexes for live sync.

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

-- Composite performance indexes to eliminate table scans on live boards & kitchen queues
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
