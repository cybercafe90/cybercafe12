create or replace function public.print_shop_subscription_revenue()
returns numeric
language sql
stable
security definer
set search_path=public,pg_temp
as $$
  select coalesce(sum(amount_inr),0)::numeric
  from public.print_shop_subscriptions
  where status='paid';
$$;
revoke all on function public.print_shop_subscription_revenue() from public,anon,authenticated;
grant execute on function public.print_shop_subscription_revenue() to service_role;
