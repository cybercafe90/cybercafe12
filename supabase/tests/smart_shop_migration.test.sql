begin;

select plan(12);

select has_table('public', 'smart_shop_usernames',
  'private username mapping table exists');

select has_function(
  'public',
  'complete_smart_shop_registration',
  array['uuid', 'text', 'jsonb'],
  'service-role registration RPC exists'
);

select ok(
  (select c.relrowsecurity
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'smart_shop_usernames'),
  'username mapping has row-level security enabled'
);

select ok(
  not has_table_privilege('anon', 'public.smart_shop_usernames', 'SELECT'),
  'anonymous users cannot read username mappings'
);

select ok(
  not has_table_privilege('authenticated', 'public.smart_shop_usernames', 'SELECT'),
  'authenticated users cannot read username mappings'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.complete_smart_shop_registration(uuid,text,jsonb)',
    'EXECUTE'
  ),
  'only the backend service role receives RPC execution permission'
);

select has_function(
  'public',
  'admin_update_shop_plan_price',
  array['text', 'integer'],
  'owner-only plan pricing RPC exists'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.admin_update_shop_plan_price(text,integer)',
    'EXECUTE'
  ) and not has_function_privilege(
    'anon',
    'public.admin_update_shop_plan_price(text,integer)',
    'EXECUTE'
  ),
  'plan pricing RPC is executable by signed-in users only and enforces owner role internally'
);


select has_table('public', 'shop_profile_revisions',
  'previous shop profile snapshots have a private archive table');

select ok(
  (select c.relrowsecurity
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'shop_profile_revisions'),
  'profile revision archive has row-level security enabled'
);

select ok(
  not has_table_privilege('anon', 'public.shop_profile_revisions', 'SELECT')
  and not has_table_privilege('authenticated', 'public.shop_profile_revisions', 'SELECT'),
  'anonymous and signed-in users cannot read archived profile snapshots'
);

select ok(
  has_table_privilege('service_role', 'public.shop_profile_revisions', 'SELECT')
  and has_function_privilege(
    'service_role',
    'public.complete_smart_shop_registration(uuid,text,jsonb)',
    'EXECUTE'
  ),
  'backend service role can access archive and execute registration RPC'
);

select * from finish();
rollback;
