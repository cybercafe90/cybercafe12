-- Legacy investigation audit extension. The investigation tables were not part
-- of every installation and the portal has since been retired. Keep existing
-- installations compatible while allowing a clean database to migrate.
do $migration$
begin
  if to_regclass('public.security_actions') is not null then
    alter table public.security_actions
      drop constraint if exists security_actions_action_type_check;
    alter table public.security_actions
      add constraint security_actions_action_type_check
      check (action_type = any (array[
        'managed_challenge',
        'temporary_ip_block',
        'release_ip',
        'mark_new',
        'mark_investigating',
        'mark_contained',
        'mark_resolved',
        'false_positive'
      ]::text[]));
  end if;
end
$migration$;
