-- Persist the shop owner's public-display consent and make withdrawal effective.
-- Review/apply only after testing in an isolated Supabase project.

alter table public.shop_profiles
  add column if not exists public_display_consent boolean not null default false,
  add column if not exists public_display_consent_at timestamptz;

create or replace function private.enforce_shop_public_display_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.public_display_consent is distinct from true then
      raise exception 'Public display consent is required to publish a shop profile'
        using errcode = '23514';
    end if;
    new.public_display_consent_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.public_display_consent is distinct from old.public_display_consent then
      new.public_display_consent_at := case
        when new.public_display_consent then now()
        else null
      end;
    elsif new.public_display_consent then
      new.public_display_consent_at := old.public_display_consent_at;
    else
      new.public_display_consent_at := null;
    end if;
    return new;
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_shop_public_display_consent() from public, anon, authenticated;
drop trigger if exists shop_profiles_public_consent_guard on public.shop_profiles;
create trigger shop_profiles_public_consent_guard
before insert or update on public.shop_profiles
for each row execute function private.enforce_shop_public_display_consent();

create or replace function public.get_public_shop_profile(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'id', p.id,
    'shop_name', p.shop_name,
    'slug', p.slug,
    'owner_name', p.owner_name,
    'phone', p.phone,
    'email', p.email,
    'category', p.category,
    'description', p.description,
    'address', p.address,
    'logo_path', p.logo_path,
    'facebook_url', p.facebook_url,
    'instagram_url', p.instagram_url,
    'whatsapp_number', p.whatsapp_number,
    'upi_id', p.upi_id,
    'plan_code', p.plan_code
  )
  from public.shop_profiles p
  where p.slug = p_slug
    and p.is_published = true
    and p.status = 'active'
    and p.public_display_consent = true
  limit 1;
$function$;

revoke all on function public.get_public_shop_profile(text) from public;
grant execute on function public.get_public_shop_profile(text) to anon, authenticated;

comment on column public.shop_profiles.public_display_consent is
  'Owner attestation that the submitted profile details/logo may be displayed publicly. False immediately removes it from public RPC results.';
comment on column public.shop_profiles.public_display_consent_at is
  'Server-generated timestamp for the latest affirmative public-display consent.';
