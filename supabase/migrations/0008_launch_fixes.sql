-- 0008 · Launch fixes from the 2026-12-29 security review (COLLAB.md).
-- Safe to run more than once. Run after 0007_popular.sql, in the Supabase SQL Editor.
--
--   1. A payment that lands on a cancelled order is refunded (queued for the admin's "Send refunds").
--   2. A replayed Stripe webhook no longer turns a refunded order back into "paid".
--   3. Unpaid online orders expire after 30 minutes (every 10 minutes, pg_cron), so they stop
--      holding coupons and cluttering the customer's orders.
--   4. A customer can have at most 5 "pay at the stall" orders that no truck has accepted yet
--      (stops someone flooding the trucks with fake tickets).
--   5. Names, phone numbers, table numbers and notes are cut to sensible lengths.
--   6. Cancelling locks the order's tickets, so it can't race a truck accepting the order.
--   7. Truck staff can't move a dish into another truck's menu section.
--   8. Dish photo uploads: images only (JPEG, PNG, WebP), at most 5 MB.
--   9. Tables added in 0005/0006 get explicit revokes, so their grants mean what they say.
--
-- New error code for the apps and website: too_many_open_orders.

-- ------------------------------------------------------------ 1 + 2. mark_order_paid
create or replace function public.mark_order_paid(p_order_id uuid, p_payment_ref text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  select status::text into v_status from public.orders where id = p_order_id for update;
  if not found then return; end if;

  -- Only an unpaid order becomes paid: a retried webhook after a refund changes nothing.
  update public.orders
  set payment_status = 'paid',
      payment_ref = p_payment_ref,
      status = case when status = 'awaiting_payment' then 'active' else status end
  where id = p_order_id and payment_status = 'unpaid';
  if not found then return; end if;

  -- Paid after the customer cancelled (or after it expired): give the money back, don't cook it.
  if v_status = 'cancelled' then
    perform public._queue_refund(p_order_id, null, 2147483647, 'Paid after the order was cancelled', null);
    return;
  end if;

  update public.stall_orders
  set status = 'placed', placed_at = now()
  where order_id = p_order_id and status = 'pending';
end;
$$;
revoke all on function public.mark_order_paid(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text) to service_role;

-- ------------------------------------------------------------ 3. expire unpaid online orders
create or replace function public.expire_unpaid_orders()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_ids from public.orders
  where status = 'awaiting_payment' and payment_status = 'unpaid'
    and created_at < now() - interval '30 minutes';
  if cardinality(v_ids) = 0 then return 0; end if;

  update public.stall_orders set status = 'cancelled', completed_at = now()
  where order_id = any (v_ids) and status = 'pending';
  update public.orders set status = 'cancelled' where id = any (v_ids);
  return cardinality(v_ids);
end;
$$;
revoke all on function public.expire_unpaid_orders() from public, anon, authenticated;
grant execute on function public.expire_unpaid_orders() to service_role;

-- Supabase has pg_cron; the local test database doesn't, so this step skips itself there.
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.unschedule(jobid) from cron.job where jobname = 'open-sky-expire-unpaid-orders';
    perform cron.schedule('open-sky-expire-unpaid-orders', '*/10 * * * *', 'select public.expire_unpaid_orders()');
  end if;
end;
$cron$;

-- ------------------------------------------------------------ 4 + 5. guard new orders
create or replace function public._order_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.customer_name := left(new.customer_name, 80);
  new.customer_phone := left(new.customer_phone, 24);
  new.table_no := left(new.table_no, 12);
  new.note := left(new.note, 300);

  -- Untouched = no truck has accepted any part of it yet, placed in the last 3 hours.
  if new.payment_method = 'pay_at_stall' and (
    select count(*) from public.orders o
    where o.customer_id = new.customer_id
      and o.payment_method = 'pay_at_stall'
      and o.payment_status = 'unpaid'
      and o.status = 'active'
      and o.created_at > now() - interval '3 hours'
      and not exists (
        select 1 from public.stall_orders so where so.order_id = o.id and so.status not in ('placed', 'cancelled')
      )
  ) >= 5 then
    raise exception 'too_many_open_orders';
  end if;
  return new;
end;
$$;
revoke all on function public._order_guard() from public, anon, authenticated;
drop trigger if exists orders_guard on public.orders;
create trigger orders_guard before insert on public.orders
  for each row execute function public._order_guard();

create or replace function public._order_item_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.note := left(new.note, 200);
  return new;
end;
$$;
revoke all on function public._order_item_guard() from public, anon, authenticated;
drop trigger if exists order_items_guard on public.order_items;
create trigger order_items_guard before insert on public.order_items
  for each row execute function public._order_item_guard();

-- ------------------------------------------------------------ 6. cancel_order, with row locks
create or replace function public.cancel_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.orders
  where id = p_order_id and (customer_id = auth.uid() or public.is_admin())
  for update;
  if not found then
    raise exception 'not_found';
  end if;

  -- Hold the tickets so a truck can't accept one between this check and the update.
  perform 1 from public.stall_orders where order_id = p_order_id for update;

  if exists (
    select 1 from public.stall_orders
    where order_id = p_order_id and status not in ('pending', 'placed', 'cancelled')
  ) then
    raise exception 'already_in_progress';
  end if;

  update public.stall_orders
  set status = 'cancelled', completed_at = now()
  where order_id = p_order_id and status in ('pending', 'placed');

  update public.orders set status = 'cancelled' where id = p_order_id;

  perform public._queue_refund(p_order_id, null, 2147483647, 'Order cancelled', auth.uid());
end;
$$;

-- ------------------------------------------------------------ 7. staff edits stay inside their truck
drop policy if exists menu_items_staff_update on public.menu_items;
create policy menu_items_staff_update on public.menu_items for update
  using (public.is_staff_of(stall_id))
  with check (
    public.is_staff_of(stall_id)
    and (category_id is null or exists (
      select 1 from public.menu_categories c where c.id = category_id and c.stall_id = menu_items.stall_id
    ))
  );

-- ------------------------------------------------------------ 8. photo uploads: images only, 5 MB
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'],
    file_size_limit = 5242880
where id = 'catalog';

-- ------------------------------------------------------------ 9. explicit grants for 0005/0006 tables
revoke all on public.coupons, public.menu_option_groups, public.menu_options, public.favorites,
  public.stall_hours, public.order_ratings, public.refunds, public.device_tokens
  from anon, authenticated;

grant select on public.coupons to anon, authenticated;
grant insert, update, delete on public.coupons to authenticated;
grant select on public.menu_option_groups, public.menu_options, public.stall_hours to anon, authenticated;
grant insert, update, delete on public.menu_option_groups, public.menu_options to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select on public.order_ratings, public.refunds, public.device_tokens to authenticated;
