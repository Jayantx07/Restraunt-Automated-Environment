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
