begin;

select plan(7);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values (
  '99999999-9999-9999-9999-999999999991',
  'authenticated',
  'authenticated',
  '{"provider":"anonymous","providers":["anonymous"]}',
  '{}',
  true
);

set local role authenticated;

select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999991', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"99999999-9999-9999-9999-999999999991","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points(null) ->> 'code',
  'invalid_request',
  'null request ids are rejected with invalid_request'
);

create temp table bootstrap_first as
select public.bootstrap_points('90000000-0000-0000-0000-000000000001') as response;

reset role;

update private.api_requests
   set payload_hash = private.hash_payload(
     '{"grant_amount":2400,"operation":"bootstrap_points"}'::jsonb
   )
 where actor_id = '99999999-9999-9999-9999-999999999991'::uuid
   and operation = 'bootstrap_points'
   and request_id = '90000000-0000-0000-0000-000000000001'::uuid;

set local role authenticated;

select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999991', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"99999999-9999-9999-9999-999999999991","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('90000000-0000-0000-0000-000000000001') ->> 'code',
  'idempotency_conflict',
  'public bootstrap returns idempotency_conflict when the stored request payload drifts'
);

reset role;

insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
values (
  '90000000-0000-0000-0000-000000000010'::uuid,
  '99999999-9999-9999-9999-999999999991'::uuid,
  'todo1_transfer',
  '90000000-0000-0000-0000-000000000011'::uuid,
  private.hash_payload('{"amount":25,"operation":"todo1_transfer"}'::jsonb)
);

create temp table transfer_success as
select private.create_point_transfer(
  '99999999-9999-9999-9999-999999999991'::uuid,
  'todo1_transfer',
  '90000000-0000-0000-0000-000000000011'::uuid,
  '90000000-0000-0000-0000-000000000010'::uuid,
  (
    select id
      from private.point_accounts
     where account_kind = 'house_treasury'
       and account_ref = 'house_treasury'
  ),
  (
    select id
      from private.point_accounts
     where account_kind = 'user'
       and owner_user_id = '99999999-9999-9999-9999-999999999991'::uuid
  ),
  25
) as transaction_id;

select is(
  (
    select count(*)
      from private.point_transactions
     where id = (select transaction_id from transfer_success)
  ),
  1::bigint,
  'private.create_point_transfer persists a transaction row on success'
);

select is(
  (
    select count(*)
      from private.point_entries
     where transaction_id = (select transaction_id from transfer_success)
  ),
  2::bigint,
  'private.create_point_transfer writes exactly two ledger entries on success'
);

select is(
  (
    select sum(amount)::bigint
      from private.point_entries
     where transaction_id = (select transaction_id from transfer_success)
  ),
  0::bigint,
  'private.create_point_transfer remains zero-sum on success'
);

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'user'
       and owner_user_id = '99999999-9999-9999-9999-999999999991'::uuid
  ),
  1225::bigint,
  'private.create_point_transfer credits the recipient account balance'
);

select throws_ok(
  $$
    update private.point_accounts
       set balance = balance + 1,
           updated_at = statement_timestamp()
     where account_kind = 'house_treasury'
       and account_ref = 'house_treasury'
  $$,
  'P0001',
  'point_accounts.balance may only change through the ledger transfer path',
  'successful transfers do not leave the direct balance update guard bypass enabled'
);

select * from finish();

rollback;
