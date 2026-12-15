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
