begin;

select plan(11);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  (
    '22333333-0000-0000-0000-0000000000a1',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '22333333-0000-0000-0000-0000000000b2',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  );

set local role authenticated;

select set_config('request.jwt.claim.sub', '22333333-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22333333-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('92200000-0000-0000-0000-000000000001') ->> 'code',
  'bootstrapped',
  'owner bootstrap succeeds before publish flows'
);

select set_config('request.jwt.claim.sub', '22333333-0000-0000-0000-0000000000b2', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22333333-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('92200000-0000-0000-0000-000000000002') ->> 'code',
  'bootstrapped',
  'other actor bootstrap succeeds before unauthorized publish checks'
);

reset role;
set local role service_role;

create temp table approved_review as
select public.create_reviewed_declaration(
  '22333333-0000-0000-0000-0000000000a1',
  '今週中にジムへ行く',
  'this_sunday_2359_jst',
  '92200000-0000-0000-0000-000000000010'
) as response;

grant select on approved_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '22333333-0000-0000-0000-0000000000b2', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22333333-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.publish_declaration(
    ((select response ->> 'declarationId' from approved_review))::uuid,
    '92200000-0000-0000-0000-000000000020'
  ) ->> 'code',
  'forbidden_owner',
  'non-owners cannot publish another user declaration'
);

select set_config('request.jwt.claim.sub', '22333333-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22333333-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

create temp table published_open as
select public.publish_declaration(
  ((select response ->> 'declarationId' from approved_review))::uuid,
  '92200000-0000-0000-0000-000000000021'
) as response;

grant select on published_open to authenticated;

select is(
  (select response ->> 'code' from published_open),
  'published',
  'owner can publish an approved future declaration'
);

select is(
  public.publish_declaration(
    ((select response ->> 'declarationId' from approved_review))::uuid,
    '92200000-0000-0000-0000-000000000021'
  )::text,
  (select response::text from published_open),
  'same publish request id and payload replays the stored publish response byte-for-byte'
);

select is(
  public.publish_declaration(
    ((select response ->> 'declarationId' from approved_review))::uuid,
    '92200000-0000-0000-0000-000000000022'
  ) ->> 'code',
  'invalid_state',
  'a second publish attempt is rejected after the declaration is already open'
);

reset role;

select is(
  (
    select pg_catalog.concat(do_points, ':', no_points, ':', version)
      from public.declaration_stats
     where declaration_id = ((select response ->> 'declarationId' from approved_review))::uuid
  ),
  '100:100:1',
  'publish creates declaration_stats with expected seed points and version 1'
);

select is(
  (
    select pg_catalog.count(*)::bigint
      from private.point_transactions
     where actor_id = '22333333-0000-0000-0000-0000000000a1'
       and request_id = '92200000-0000-0000-0000-000000000021'
  ),
  1::bigint,
  'publish records exactly one seed point transaction'
);

select is(
  (
    select pg_catalog.count(*)::bigint
      from private.point_entries
     where transaction_id in (
       select id
         from private.point_transactions
        where actor_id = '22333333-0000-0000-0000-0000000000a1'
          and request_id = '92200000-0000-0000-0000-000000000021'
     )
  ),
  3::bigint,
  'the publish seed transaction has exactly three entries'
);

select is(
  (
    select pg_catalog.string_agg(amount::text, ',' order by amount)
      from private.point_entries
     where transaction_id in (
       select id
         from private.point_transactions
        where actor_id = '22333333-0000-0000-0000-0000000000a1'
          and request_id = '92200000-0000-0000-0000-000000000021'
     )
  ),
  '-200,100,100',
  'the publish seed transaction debits house 200 and credits do/no 100 each'
);

select is(
  (
    select pg_catalog.sum(amount)::bigint
      from private.point_entries
     where transaction_id in (
       select id
         from private.point_transactions
        where actor_id = '22333333-0000-0000-0000-0000000000a1'
          and request_id = '92200000-0000-0000-0000-000000000021'
     )
  ),
  0::bigint,
  'the one publish seed transaction remains balanced to zero'
);

select * from finish();

rollback;
