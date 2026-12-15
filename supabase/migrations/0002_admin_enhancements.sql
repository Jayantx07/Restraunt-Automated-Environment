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
