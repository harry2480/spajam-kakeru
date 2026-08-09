begin;

select plan(19);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  (
    '00000000-0000-0000-0000-0000000000a1',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '00000000-0000-0000-0000-0000000000b2',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '00000000-0000-0000-0000-0000000000c3',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '00000000-0000-0000-0000-0000000000d4',
    'authenticated',
    'authenticated',
    '{"provider":"email","providers":["email"]}',
    '{}',
    false
  );

select is(
  (
    select count(*)
      from public.profiles
     where id in (
       '00000000-0000-0000-0000-0000000000a1',
       '00000000-0000-0000-0000-0000000000b2'
     )
  ),
  2::bigint,
  'auth.users trigger creates one profile row per new anonymous user'
);

select is(
  (
    select count(*)
      from private.point_accounts
     where account_kind = 'user'
       and owner_user_id in (
         '00000000-0000-0000-0000-0000000000a1',
         '00000000-0000-0000-0000-0000000000b2'
       )
       and balance = 0
  ),
  2::bigint,
  'auth.users trigger creates one zero-balance user account per new anonymous user'
);

set local role authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

create temp table bootstrap_a_first as
select public.bootstrap_points('10000000-0000-0000-0000-000000000001') as response;

select is(
  (select response ->> 'code' from bootstrap_a_first),
  'bootstrapped',
  'first anonymous bootstrap succeeds'
);

select is(
  public.bootstrap_points('10000000-0000-0000-0000-000000000001')::text,
  (select response::text from bootstrap_a_first),
  'same request id and payload returns the stored bootstrap response'
);

reset role;

select is(
  (
    select count(*)
      from private.point_transactions
     where actor_id = '00000000-0000-0000-0000-0000000000a1'
       and operation = 'bootstrap_points'
  ),
  1::bigint,
  'replaying the same bootstrap request does not create another transaction'
);

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'user'
       and owner_user_id = '00000000-0000-0000-0000-0000000000a1'
  ),
  1200::bigint,
  'first user receives exactly 1200 points'
);

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'house_treasury'
       and account_ref = 'house_treasury'
  ),
  999998800::bigint,
  'house treasury decrements by the first 1200-point bootstrap'
);

select is(
  (
    select is_conflict::text
      from private.register_api_request(
        '00000000-0000-0000-0000-0000000000a1',
        'bootstrap_points',
        '10000000-0000-0000-0000-000000000001',
        '{"grant_amount":1201,"operation":"bootstrap_points"}'::jsonb
      )
  ),
  'true',
  'generic api_requests helper detects same-key different-payload conflict under privileged test context'
);

set local role authenticated;

select is(
  public.bootstrap_points('10000000-0000-0000-0000-000000000002') ->> 'code',
  'already_bootstrapped',
  'a different request id after bootstrap reports already_bootstrapped'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('10000000-0000-0000-0000-000000000003') ->> 'code',
  'bootstrapped',
  'second anonymous user bootstraps independently'
);

reset role;

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'user'
       and owner_user_id = '00000000-0000-0000-0000-0000000000b2'
  ),
  1200::bigint,
  'second user also receives exactly 1200 points'
);

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'house_treasury'
       and account_ref = 'house_treasury'
  ),
  999997600::bigint,
  'house treasury reflects two successful bootstrap transfers'
);

select is(
  (
    select count(*)
      from (
        select transaction_id
          from private.point_entries
         group by transaction_id
        having sum(amount) <> 0
      ) as unbalanced_transactions
  ),
  0::bigint,
  'every operational point transaction balances to zero'
);

set local role authenticated;

select throws_ok(
  $$ insert into public.profiles (id) values ('00000000-0000-0000-0000-00000000feed') $$,
  'permission denied for table profiles',
  'authenticated clients cannot insert profiles directly'
);

select throws_ok(
  $$ select * from public.profiles where id = '00000000-0000-0000-0000-0000000000a1' $$,
  'permission denied for table profiles',
  'authenticated clients cannot read raw profile rows directly'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d4', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":false}',
  true
);

select is(
  public.bootstrap_points('10000000-0000-0000-0000-000000000004') ->> 'code',
  'not_anonymous',
  'non-anonymous authenticated users cannot call the anonymous bootstrap path'
);

reset role;
set local role anon;

select throws_ok(
  $$ select public.bootstrap_points('10000000-0000-0000-0000-000000000005') $$,
  'permission denied for function bootstrap_points',
  'unauthenticated clients cannot execute bootstrap_points'
);

reset role;

select set_config('private.allow_balance_update', 'on', true);

update private.point_accounts
   set balance = 1000,
       updated_at = statement_timestamp()
 where account_kind = 'house_treasury'
   and account_ref = 'house_treasury';

set local role authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('10000000-0000-0000-0000-000000000006') ->> 'code',
  'treasury_exhausted',
  'bootstrap fails cleanly when the house treasury cannot cover 1200 points'
);

reset role;

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'user'
       and owner_user_id = '00000000-0000-0000-0000-0000000000c3'
  ),
  0::bigint,
  'treasury exhaustion leaves the new user balance unchanged'
);

select * from finish();

rollback;
