-- 0009 · Admin tools: customers list + blocking (A5), schedules (A8), activity log (A9).
-- Safe to run more than once. Run after 0008_launch_fixes.sql, in the Supabase SQL Editor.
--
--   1. Schedules: a menu section or a poster can have days and hours ("Lunch menu, Mon-Fri 11-3"),
--      and a poster can have a start and end date. Times are the park's time zone.
--      Posters outside their schedule are not sent to customers; dishes outside it can't be ordered.
--   2. Customers: admin_customers() lists them with order count and money spent.
--      set_customer_blocked() stops (or allows again) new orders from one customer.
--   3. Activity log: who changed a price, dish, section, poster, coupon, truck, setting or login, and when.
--      Only admins can read it. Nobody can edit it from the apps or the website.
--
-- New error codes for the apps and website: not_served_now, account_blocked, cannot_block_staff.

-- ============================================================ 1. schedules
alter table public.menu_categories
  add column if not exists days int[],
  add column if not exists from_time time,
  add column if not exists to_time time;

alter table public.banners
  add column if not exists days int[],
  add column if not exists from_time time,
  add column if not exists to_time time,
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz;

comment on column public.menu_categories.days is '0 = Sunday … 6 = Saturday. Null = every day.';
comment on column public.banners.days is '0 = Sunday … 6 = Saturday. Null = every day.';

alter table public.menu_categories drop constraint if exists menu_categories_schedule;
alter table public.menu_categories add constraint menu_categories_schedule check (
  (days is null or (cardinality(days) between 1 and 7 and days <@ array[0, 1, 2, 3, 4, 5, 6]))
  and (from_time is null) = (to_time is null)
  and (from_time is null or from_time <> to_time)
);
alter table public.banners drop constraint if exists banners_schedule;
alter table public.banners add constraint banners_schedule check (
  (days is null or (cardinality(days) between 1 and 7 and days <@ array[0, 1, 2, 3, 4, 5, 6]))
  and (from_time is null) = (to_time is null)
  and (from_time is null or from_time <> to_time)
  and (starts_at is null or ends_at is null or ends_at > starts_at)
);

-- Is p_at inside the given days and hours? Hours may run past midnight (18:00 to 02:00): the early
-- part then belongs to the day the evening started on, like truck opening hours.
create or replace function public.on_schedule(p_days int[], p_from time, p_to time, p_at timestamptz default now())
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_local timestamp;
  v_dow int;
  v_t time;
begin
  if p_days is null and p_from is null then return true; end if;
  select p_at at time zone timezone into v_local from public.park_settings where id = 1;
  v_dow := extract(dow from v_local)::int;
  v_t := v_local::time;
  if p_from is null then return v_dow = any (p_days); end if;
  if p_from < p_to then
    return (p_days is null or v_dow = any (p_days)) and v_t >= p_from and v_t < p_to;
  end if;
  return ((p_days is null or v_dow = any (p_days)) and v_t >= p_from)
      or ((p_days is null or (v_dow + 6) % 7 = any (p_days)) and v_t < p_to);
end;
$$;
revoke all on function public.on_schedule(int[], time, time, timestamptz) from public;
grant execute on function public.on_schedule(int[], time, time, timestamptz) to anon, authenticated, service_role;

drop policy if exists banners_read on public.banners;
create policy banners_read on public.banners for select using (
  public.is_admin()
  or (
    is_active
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
    and public.on_schedule(days, from_time, to_time)
  )
);

-- A dish can only be ordered while its menu section is being served (at pickup time, for a later order).
create or replace function public._order_item_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.note := left(new.note, 200);
  if exists (
    select 1
    from public.menu_items m
    join public.menu_categories c on c.id = m.category_id
    where m.id = new.menu_item_id
      and not public.on_schedule(c.days, c.from_time, c.to_time, coalesce(
        (select o.pickup_at from public.stall_orders so join public.orders o on o.id = so.order_id where so.id = new.stall_order_id),
        now()
      ))
  ) then
    raise exception 'not_served_now';
  end if;
  return new;
end;
$$;
revoke all on function public._order_item_guard() from public, anon, authenticated;

-- ============================================================ 2. customers
-- A separate table, because customers can read their own profile and shouldn't see the reason.
create table if not exists public.customer_blocks (
  customer_id uuid primary key references public.profiles (id) on delete cascade,
  reason text,
  blocked_by uuid references public.profiles (id) on delete set null,
  blocked_at timestamptz not null default now()
);
alter table public.customer_blocks enable row level security;
revoke all on public.customer_blocks from anon, authenticated;
grant select on public.customer_blocks to authenticated;
grant all on public.customer_blocks to service_role;
drop policy if exists customer_blocks_read on public.customer_blocks;
create policy customer_blocks_read on public.customer_blocks for select using (public.is_admin());

-- Same as 0008, plus the block check.
create or replace function public._order_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.customer_blocks b where b.customer_id = new.customer_id) then
    raise exception 'account_blocked';
  end if;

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

-- Orders: everything placed, minus cancelled and never-paid ones.
-- Spent: online orders after refunds, plus what was picked up and paid for at the trucks.
create or replace function public.admin_customers(p_search text default null, p_blocked_only boolean default false, p_limit int default 200)
returns table (
  id uuid, full_name text, phone text, email text, created_at timestamptz,
  orders int, spent_cents bigint, last_order_at timestamptz,
  blocked_at timestamptz, block_reason text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_text text := lower(nullif(btrim(p_search), ''));
  v_digits text := regexp_replace(coalesce(p_search, ''), '\D', '', 'g');
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  with totals as (
    select
      o.customer_id,
      count(*) filter (where o.status not in ('cancelled', 'awaiting_payment'))::int as n,
      sum(case
        when o.payment_method = 'online' and o.payment_status <> 'unpaid' then o.total_cents - coalesce(o.refunded_cents, 0)
        when o.payment_method = 'pay_at_stall' then coalesce((
          select sum(so.subtotal_cents - so.discount_cents + so.tax_cents)
          from public.stall_orders so where so.order_id = o.id and so.status = 'completed'
        ), 0)
        else 0
      end)::bigint as spent,
      max(o.created_at) as last_at
    from public.orders o
    group by o.customer_id
  )
  select p.id, p.full_name, p.phone, u.email::text, p.created_at,
    coalesce(t.n, 0), coalesce(t.spent, 0)::bigint, t.last_at,
    b.blocked_at, b.reason
  from public.profiles p
  left join auth.users u on u.id = p.id
  left join totals t on t.customer_id = p.id
  left join public.customer_blocks b on b.customer_id = p.id
  where p.role = 'customer'
    and (not coalesce(p_blocked_only, false) or b.customer_id is not null)
    and (
      v_text is null
      or position(v_text in lower(coalesce(p.full_name, ''))) > 0
      or position(v_text in lower(coalesce(u.email::text, ''))) > 0
      or (length(v_digits) >= 3 and position(v_digits in regexp_replace(coalesce(p.phone, ''), '\D', '', 'g')) > 0)
    )
  order by t.last_at desc nulls last, p.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$$;
revoke all on function public.admin_customers(text, boolean, int) from public, anon;
grant execute on function public.admin_customers(text, boolean, int) to authenticated;

create or replace function public.set_customer_blocked(p_customer_id uuid, p_blocked boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select role::text into v_role from public.profiles where id = p_customer_id;
  if not found then raise exception 'customer_not_found'; end if;
  if v_role <> 'customer' then raise exception 'cannot_block_staff'; end if;

  if p_blocked then
    insert into public.customer_blocks (customer_id, reason, blocked_by)
    values (p_customer_id, left(nullif(btrim(p_reason), ''), 300), auth.uid())
    on conflict (customer_id) do update set reason = excluded.reason;
  else
    delete from public.customer_blocks where customer_id = p_customer_id;
  end if;
end;
$$;
revoke all on function public.set_customer_blocked(uuid, boolean, text) from public, anon;
grant execute on function public.set_customer_blocked(uuid, boolean, text) to authenticated;

-- ============================================================ 3. activity log
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor text not null,
  action text not null check (action in ('added', 'changed', 'deleted')),
  entity text not null,
  entity_id text,
  label text,
  -- {"price_cents": {"from": 899, "to": 999}}
  changes jsonb not null default '{}'
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
grant all on public.audit_log to service_role;
drop policy if exists audit_log_read on public.audit_log;
create policy audit_log_read on public.audit_log for select using (public.is_admin());

-- Records changes made by a signed-in admin or truck. Everyday switches (sold out, open/closed,
-- pause) and list order are left out, so price and coupon changes stay easy to find.
create or replace function public._audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  v_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_skip text[] := array['updated_at', 'created_at', 'sort_order', 'is_available', 'is_open', 'paused_until'];
  v_changes jsonb := '{}';
  v_label text;
  v_actor text;
begin
  if v_uid is null then return null; end if;                                   -- SQL editor, seed, service key

  -- Deleted together with its truck, section, dish or option group: the parent's entry is enough.
  if tg_op = 'DELETE' and (
    (v_row ->> 'stall_id' is not null and not exists (select 1 from public.stalls where id = v_row ->> 'stall_id'))
    or (v_row ->> 'category_id' is not null and not exists (select 1 from public.menu_categories where id = v_row ->> 'category_id'))
    or (v_row ->> 'group_id' is not null and not exists (select 1 from public.menu_option_groups where id::text = v_row ->> 'group_id'))
    or (tg_table_name = 'menu_option_groups' and not exists (select 1 from public.menu_items where id = v_row ->> 'menu_item_id'))
  ) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k.key, jsonb_build_object('from', v_old -> k.key, 'to', k.value)), '{}')
    into v_changes
    from jsonb_each(v_new) as k
    where (v_old -> k.key) is distinct from k.value and k.key <> all (v_skip);
    if v_changes = '{}'::jsonb then return null; end if;
  elsif v_row ? 'price_cents' then
    v_changes := jsonb_build_object('price_cents', jsonb_build_object('from', v_old -> 'price_cents', 'to', v_new -> 'price_cents'));
  end if;

  v_label := coalesce(v_row ->> 'code', v_row ->> 'name', v_row ->> 'title');
  if tg_table_name in ('customer_blocks', 'stall_staff') then
    select coalesce(p.full_name, p.phone, u.email::text) into v_label
    from public.profiles p left join auth.users u on u.id = p.id
    where p.id = coalesce(v_row ->> 'customer_id', v_row ->> 'user_id')::uuid;
  elsif tg_table_name = 'menu_options' then
    -- "Fish Curry: Extra pulka"
    select mi.name || ': ' || v_label into v_label
    from public.menu_option_groups g join public.menu_items mi on mi.id = g.menu_item_id
    where g.id::text = v_row ->> 'group_id';
    v_label := coalesce(v_label, v_row ->> 'name');
  elsif tg_table_name = 'menu_option_groups' then
    select mi.name || ': ' || v_label into v_label from public.menu_items mi where mi.id = v_row ->> 'menu_item_id';
    v_label := coalesce(v_label, v_row ->> 'name');
  end if;

  select coalesce(u.email::text, p.full_name, p.phone, 'Unknown') into v_actor
  from public.profiles p left join auth.users u on u.id = p.id where p.id = v_uid;

  insert into public.audit_log (actor_id, actor, action, entity, entity_id, label, changes)
  values (
    v_uid, coalesce(v_actor, 'Unknown'),
    case tg_op when 'INSERT' then 'added' when 'UPDATE' then 'changed' else 'deleted' end,
    tg_table_name, coalesce(v_row ->> 'id', v_row ->> 'customer_id', v_row ->> 'stall_id'), v_label, v_changes
  );
  return null;
end;
$$;
revoke all on function public._audit() from public, anon, authenticated;

do $audit$
declare
  t text;
begin
  foreach t in array array['menu_items', 'menu_categories', 'menu_option_groups', 'menu_options', 'stalls', 'banners', 'coupons', 'park_settings', 'stall_staff', 'customer_blocks'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public._audit()', t || '_audit', t);
  end loop;
end;
$audit$;
