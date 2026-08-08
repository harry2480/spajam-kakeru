begin;

select plan(10);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values (
  '33333333-0000-0000-0000-0000000000a1',
  'authenticated',
  'authenticated',
  '{"provider":"anonymous","providers":["anonymous"]}',
  '{}',
  true
);

set local role authenticated;

select set_config('request.jwt.claim.sub', '33333333-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"33333333-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('93000000-0000-0000-0000-000000000001') ->> 'code',
  'bootstrapped',
  'authenticated declaration owner can bootstrap before security checks'
);

reset role;
set local role service_role;

create temp table service_review as
select public.create_reviewed_declaration(
  '33333333-0000-0000-0000-0000000000a1',
  '今月末までにレポートを提出する',
  'end_of_month_jst',
  '93000000-0000-0000-0000-000000000010'
) as response;

grant select on service_review to authenticated;

reset role;
set local role authenticated;

select throws_ok(
  $$ select * from public.declarations $$,
  'permission denied for table declarations',
  'authenticated clients cannot read raw declaration rows directly'
);

select throws_ok(
  $$ select * from public.declaration_stats $$,
  'permission denied for table declaration_stats',
  'authenticated clients cannot read raw declaration_stats rows directly'
);

create temp table point_accounts (
  id uuid,
  balance integer
) on commit drop;

select is(
  public.publish_declaration(
    ((select response ->> 'declarationId' from service_review))::uuid,
    '93000000-0000-0000-0000-000000000020'
  ) ->> 'code',
  'published',
  'publish_declaration ignores temp schema shadowing because it fixes search_path and schema-qualifies storage'
);

select is(
  (
    select pg_catalog.count(*)::bigint
      from public.declaration_cards
     where id = ((select response ->> 'declarationId' from service_review))::uuid
  ),
  1::bigint,
  'published declarations appear exactly once in the safe public card projection'
);

reset role;

select is(
  has_function_privilege(
    'authenticated',
    'private.resolve_declaration_due_at(text, timestamp with time zone)',
    'EXECUTE'
  )::text,
  'false',
  'authenticated cannot execute private.resolve_declaration_due_at'
);

select is(
  has_function_privilege(
    'anon',
    'private.publish_declaration_seed_transaction(uuid, uuid, uuid, uuid, uuid, uuid, integer)',
    'EXECUTE'
  )::text,
  'false',
  'anon cannot execute the private publish seed helper'
);

select is(
  has_function_privilege(
    'public',
    'private.classify_declaration_review(text)',
    'EXECUTE'
  )::text,
  'false',
  'PUBLIC cannot execute the private review classifier'
);

select is(
  (
    select relrowsecurity::text
      from pg_catalog.pg_class as classes
      join pg_catalog.pg_namespace as namespaces
        on namespaces.oid = classes.relnamespace
     where namespaces.nspname = 'public'
       and classes.relname = 'declarations'
  ),
  'true',
  'declarations keeps row level security enabled as defense in depth'
);

select is(
  (
    select relrowsecurity::text
      from pg_catalog.pg_class as classes
      join pg_catalog.pg_namespace as namespaces
        on namespaces.oid = classes.relnamespace
     where namespaces.nspname = 'public'
       and classes.relname = 'declaration_stats'
  ),
  'true',
  'declaration_stats keeps row level security enabled as defense in depth'
);

select * from finish();

rollback;
