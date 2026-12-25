-- Cover Smart Shop plan_code foreign keys with indexes.
create index if not exists shop_profiles_plan_code_idx
  on public.shop_profiles(plan_code);
create index if not exists shop_subscriptions_plan_code_idx
  on public.shop_subscriptions(plan_code);
create index if not exists shop_payment_orders_plan_code_idx
  on public.shop_payment_orders(plan_code);

create index if not exists shop_audit_logs_shop_id_idx
  on public.shop_audit_logs(shop_id);
create index if not exists shop_audit_logs_actor_id_idx
  on public.shop_audit_logs(actor_id);
