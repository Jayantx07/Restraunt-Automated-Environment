-- Stage 6: Hardening, Optional Table PIN, and RLS Verification

alter table public.restaurant_settings
  add column if not exists require_table_pin boolean not null default false;

alter table public.table_sessions
  add column if not exists table_pin text;
