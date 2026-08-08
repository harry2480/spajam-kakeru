begin;

select plan(7);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values (
  '77777777-7777-7777-7777-777777777777',
  'authenticated',
  'authenticated',
  '{"provider":"anonymous","providers":["anonymous"]}',
  '{}',
  true
);

create or replace function pg_temp.try_no_entry_tx()
returns void
language plpgsql
as $$
begin
  insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
  values (
    '70000000-0000-0000-0000-000000000001'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'no_entry_tx',
    '70000000-0000-0000-0000-000000000002'::uuid,
    'hash-no-entry'
  );

  insert into private.point_transactions (id, api_request_id, actor_id, operation, request_id)
  values (
    '70000000-0000-0000-0000-000000000003'::uuid,
    '70000000-0000-0000-0000-000000000001'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'no_entry_tx',
    '70000000-0000-0000-0000-000000000002'::uuid
  );

  set constraints all immediate;
end;
$$;

create or replace function pg_temp.try_one_entry_tx()
returns void
language plpgsql
as $$
begin
  insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
  values (
    '70000000-0000-0000-0000-000000000011'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'one_entry_tx',
    '70000000-0000-0000-0000-000000000012'::uuid,
    'hash-one-entry'
  );

  insert into private.point_transactions (id, api_request_id, actor_id, operation, request_id)
  values (
    '70000000-0000-0000-0000-000000000013'::uuid,
    '70000000-0000-0000-0000-000000000011'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'one_entry_tx',
    '70000000-0000-0000-0000-000000000012'::uuid
  );

  insert into private.point_entries (transaction_id, account_id, amount)
  values (
    '70000000-0000-0000-0000-000000000013'::uuid,
    (select id from private.point_accounts where account_kind = 'house_treasury'),
    -100
  );

  set constraints all immediate;
end;
$$;

create or replace function pg_temp.try_update_unbalanced_tx()
returns void
language plpgsql
as $$
begin
  insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
  values (
    '70000000-0000-0000-0000-000000000021'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'update_unbalanced_tx',
    '70000000-0000-0000-0000-000000000022'::uuid,
    'hash-update'
  );

  insert into private.point_transactions (id, api_request_id, actor_id, operation, request_id)
  values (
    '70000000-0000-0000-0000-000000000023'::uuid,
    '70000000-0000-0000-0000-000000000021'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'update_unbalanced_tx',
    '70000000-0000-0000-0000-000000000022'::uuid
  );

  insert into private.point_entries (transaction_id, account_id, amount)
  values
    ('70000000-0000-0000-0000-000000000023'::uuid, (select id from private.point_accounts where account_kind = 'house_treasury'), -100),
    ('70000000-0000-0000-0000-000000000023'::uuid, (select id from private.point_accounts where owner_user_id = '77777777-7777-7777-7777-777777777777'::uuid), 100);

  update private.point_entries
     set amount = 99
   where transaction_id = '70000000-0000-0000-0000-000000000023'::uuid
     and amount = 100;

  set constraints all immediate;
end;
$$;

create or replace function pg_temp.try_delete_unbalanced_tx()
returns void
language plpgsql
as $$
begin
  insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
  values (
    '70000000-0000-0000-0000-000000000031'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'delete_unbalanced_tx',
    '70000000-0000-0000-0000-000000000032'::uuid,
    'hash-delete'
  );

  insert into private.point_transactions (id, api_request_id, actor_id, operation, request_id)
  values (
    '70000000-0000-0000-0000-000000000033'::uuid,
    '70000000-0000-0000-0000-000000000031'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'delete_unbalanced_tx',
    '70000000-0000-0000-0000-000000000032'::uuid
  );

  insert into private.point_entries (transaction_id, account_id, amount)
  values
    ('70000000-0000-0000-0000-000000000033'::uuid, (select id from private.point_accounts where account_kind = 'house_treasury'), -100),
    ('70000000-0000-0000-0000-000000000033'::uuid, (select id from private.point_accounts where owner_user_id = '77777777-7777-7777-7777-777777777777'::uuid), 100);

  delete from private.point_entries
   where transaction_id = '70000000-0000-0000-0000-000000000033'::uuid
     and amount = 100;

  set constraints all immediate;
end;
$$;

create or replace function pg_temp.try_valid_tx()
returns void
language plpgsql
as $$
begin
  insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
  values (
    '70000000-0000-0000-0000-000000000041'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'valid_tx',
    '70000000-0000-0000-0000-000000000042'::uuid,
    'hash-valid'
  );

  insert into private.point_transactions (id, api_request_id, actor_id, operation, request_id)
  values (
    '70000000-0000-0000-0000-000000000043'::uuid,
    '70000000-0000-0000-0000-000000000041'::uuid,
    '77777777-7777-7777-7777-777777777777'::uuid,
    'valid_tx',
    '70000000-0000-0000-0000-000000000042'::uuid
  );

  insert into private.point_entries (transaction_id, account_id, amount)
  values
    ('70000000-0000-0000-0000-000000000043'::uuid, (select id from private.point_accounts where account_kind = 'house_treasury'), -100),
    ('70000000-0000-0000-0000-000000000043'::uuid, (select id from private.point_accounts where owner_user_id = '77777777-7777-7777-7777-777777777777'::uuid), 100);

  set constraints all immediate;
end;
$$;

select throws_ok(
  $$ update private.point_accounts set balance = balance + 1, updated_at = statement_timestamp() where account_kind = 'house_treasury' $$,
  'point_accounts.balance may only change through the ledger transfer path',
  'balance guard blocks direct updates when the ledger session flag is absent'
);

select throws_ok(
  $$ select pg_temp.try_no_entry_tx() $$,
  'point transaction 70000000-0000-0000-0000-000000000003 must have at least two entries',
  'a point transaction cannot commit with zero entries'
);

select throws_ok(
  $$ select pg_temp.try_one_entry_tx() $$,
  'point transaction 70000000-0000-0000-0000-000000000013 must have at least two entries',
  'a point transaction cannot commit with exactly one entry'
);

select throws_ok(
  $$ select pg_temp.try_update_unbalanced_tx() $$,
  'point transaction 70000000-0000-0000-0000-000000000023 is unbalanced by -1',
  'updating an entry cannot leave a transaction unbalanced'
);

select throws_ok(
  $$ select pg_temp.try_delete_unbalanced_tx() $$,
  'point transaction 70000000-0000-0000-0000-000000000033 must have at least two entries',
  'deleting one side of a transaction cannot commit'
);

select lives_ok(
  $$ select pg_temp.try_valid_tx() $$,
  'a valid two-entry zero-sum transaction commits cleanly'
);

set constraints all deferred;

savepoint rolled_back_tx;

insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
values (
  '70000000-0000-0000-0000-000000000051'::uuid,
  '77777777-7777-7777-7777-777777777777'::uuid,
  'rolled_back_tx',
  '70000000-0000-0000-0000-000000000052'::uuid,
  'hash-rollback'
);

insert into private.point_transactions (id, api_request_id, actor_id, operation, request_id)
values (
  '70000000-0000-0000-0000-000000000053'::uuid,
  '70000000-0000-0000-0000-000000000051'::uuid,
  '77777777-7777-7777-7777-777777777777'::uuid,
  'rolled_back_tx',
  '70000000-0000-0000-0000-000000000052'::uuid
);

insert into private.point_entries (transaction_id, account_id, amount)
values
  ('70000000-0000-0000-0000-000000000053'::uuid, (select id from private.point_accounts where account_kind = 'house_treasury'), -50),
  ('70000000-0000-0000-0000-000000000053'::uuid, (select id from private.point_accounts where owner_user_id = '77777777-7777-7777-7777-777777777777'::uuid), 50);

rollback to savepoint rolled_back_tx;

select is(
  (
    select count(*)
      from private.point_transactions
     where id = '70000000-0000-0000-0000-000000000053'::uuid
  ),
  0::bigint,
  'rolled-back transactions leave no lingering point_transaction rows'
);

select * from finish();

rollback;
