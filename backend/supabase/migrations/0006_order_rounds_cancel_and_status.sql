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
