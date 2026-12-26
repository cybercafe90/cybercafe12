-- Owner-only, audited pricing controls for Smart Shop QR plans.
-- Existing subscriptions and payment orders keep their recorded historical amounts.
create or replace function public.admin_update_shop_plan_price(
  p_plan_code text,
  p_price_paise integer
) returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old_price integer;
begin
  if not private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if p_plan_code not in ('basic', 'starter', 'pro', 'business', 'service_monthly')
     or p_price_paise is null
     or p_price_paise < 100
     or p_price_paise > 100000000 then
    raise exception 'Invalid plan pricing. Set a supported paid plan between ₹1 and ₹10,00,000.';
  end if;

  select price_paise into v_old_price
  from public.shop_plans
  where code = p_plan_code
  for update;

  if not found then
    raise exception 'Plan not found';
  end if;

  if v_old_price = p_price_paise then
    return v_old_price;
  end if;

  update public.shop_plans
  set price_paise = p_price_paise,
      updated_at = pg_catalog.now()
  where code = p_plan_code;

  insert into public.shop_audit_logs (shop_id, actor_id, action, details)
  values (
    null,
    auth.uid(),
    'plan_price_updated',
    pg_catalog.jsonb_build_object(
      'plan_code', p_plan_code,
      'old_price_paise', v_old_price,
      'new_price_paise', p_price_paise,
      'currency', 'INR'
    )
  );

  return p_price_paise;
end;
$function$;

revoke all on function public.admin_update_shop_plan_price(text, integer) from public, anon;
grant execute on function public.admin_update_shop_plan_price(text, integer) to authenticated;
