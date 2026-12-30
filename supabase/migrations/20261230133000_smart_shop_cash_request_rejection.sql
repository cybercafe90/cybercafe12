create or replace function public.admin_reject_shop_cash_payment(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.shop_cash_payment_requests%rowtype;
begin
  if not private.is_owner() then
    raise exception 'owner_role_required' using errcode = '42501';
  end if;

  select * into v_request from public.shop_cash_payment_requests
   where id = p_request_id for update;
  if not found then raise exception 'cash_request_not_found' using errcode = 'P0002'; end if;
  if v_request.status = 'rejected' then
    return pg_catalog.jsonb_build_object('rejected', true, 'duplicate', true);
  end if;
  if v_request.status <> 'pending' then
    raise exception 'cash_request_is_not_pending' using errcode = '23514';
  end if;

  update public.shop_cash_payment_requests
   set status = 'rejected', confirmed_by = auth.uid(), updated_at = pg_catalog.now()
   where id = v_request.id and status = 'pending';

  insert into public.shop_audit_logs(shop_id, actor_id, action, details)
  values (v_request.shop_id, auth.uid(), 'cash_payment_rejected',
    pg_catalog.jsonb_build_object('request_id', v_request.id, 'plan_code', v_request.plan_code,
      'amount_paise', v_request.amount_paise));

  return pg_catalog.jsonb_build_object('rejected', true, 'duplicate', false);
end;
$function$;

revoke all on function public.admin_reject_shop_cash_payment(uuid) from public, anon, authenticated;
grant execute on function public.admin_reject_shop_cash_payment(uuid) to authenticated;
