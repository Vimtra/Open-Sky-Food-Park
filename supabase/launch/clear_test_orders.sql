-- Open Sky Food Park: clear test activity ONCE, just before opening day.
--
-- Removes: orders, tokens, order items, refund records, ratings, contact messages, the activity log.
-- Keeps:   trucks, menus, prices, photos, coupons, opening hours, settings, every login and customer account.
--
-- THIS CANNOT BE UNDONE. Never run it after real customers have ordered.
-- It does not refund anyone: money is only in Stripe (test-mode payments are not real money).
--
-- Step 1. Run this file as it is. It changes nothing and lists what would go.
-- Step 2. If the list is only test orders, change 'NO' to 'YES' below and run it again.

do $clear$
declare
  confirm_delete text := 'NO';
begin
  if confirm_delete <> 'YES' then
    raise notice 'Nothing deleted. See the counts below.';
    return;
  end if;
  delete from public.orders;              -- also removes tokens, items, refunds and ratings
  delete from public.support_requests;
  delete from public.audit_log;
end;
$clear$;

select 'orders' as what, count(*) as rows, min(created_at) as oldest, max(created_at) as newest from public.orders
union all select 'contact messages', count(*), min(created_at), max(created_at) from public.support_requests
union all select 'activity log', count(*), min(at), max(at) from public.audit_log;
