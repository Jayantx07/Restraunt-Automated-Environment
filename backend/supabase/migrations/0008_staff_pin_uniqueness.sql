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
