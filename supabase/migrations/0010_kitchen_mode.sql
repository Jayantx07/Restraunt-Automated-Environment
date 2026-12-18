-- Add optional kitchen_mode to restaurant_settings so restaurants without a thermal printer
-- can run purely on a live Counter/Kitchen screen without print-failure warnings.

alter table public.restaurant_settings
  add column if not exists kitchen_mode text not null default 'screen_only'
  check (kitchen_mode in ('screen_only', 'thermal_printer'));

NOTIFY pgrst, 'reload schema';
