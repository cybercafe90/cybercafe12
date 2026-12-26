-- Restore least-privilege Data API grants for Smart Shop administration.
-- RLS remains enabled and existing row policies continue to enforce owner/shop scope.
grant select on table public.shop_subscriptions, public.shop_audit_logs, public.shop_plans to authenticated;
grant select on table public.shop_plans to anon;
grant select, insert, update on table public.shop_service_requests to authenticated;

-- Archive rather than hard-delete: retain payment/subscription history and auditability,
-- while immediately disabling the shop's public QR profile.
create or replace function public.admin_archive_shop(p_shop_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shop public.shop_profiles%rowtype;
begin
  if auth.uid() is null or not private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_shop_id is null then
    raise exception 'Shop ID is required' using errcode = '22023';
  end if;

  select * into v_shop
  from public.shop_profiles
  where id = p_shop_id
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.status <> 'archived' or v_shop.is_published or v_shop.public_display_consent then
    update public.shop_profiles
    set status = 'archived',
        is_published = false,
        public_display_consent = false,
        public_display_consent_at = null,
        updated_at = pg_catalog.now()
    where id = p_shop_id;

    insert into public.shop_audit_logs (shop_id, actor_id, action, details)
    values (
      p_shop_id, auth.uid(), 'shop_archived',
      pg_catalog.jsonb_build_object(
        'shop_name', v_shop.shop_name,
        'slug', v_shop.slug,
        'previous_status', v_shop.status,
        'previously_published', v_shop.is_published
      )
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'shop_id', p_shop_id,
    'status', 'archived',
    'is_published', false
  );
end;
$function$;

revoke all on function public.admin_archive_shop(uuid) from public, anon;
grant execute on function public.admin_archive_shop(uuid) to authenticated;
