begin;

select plan(6);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  'authenticated',
  'authenticated',
  '{"provider":"anonymous","providers":["anonymous"]}',
  '{}',
  true
);

create or replace function pg_temp.raise_credit_account_update()
returns trigger
language plpgsql
as $$
begin
  if new.id::text = pg_catalog.current_setting('pg_temp.fail_account_id', true) then
    raise exception 'forced credit update failure'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger point_accounts_forced_credit_failure
before update on private.point_accounts
for each row
execute function pg_temp.raise_credit_account_update();

create or replace function pg_temp.try_failed_transfer()
returns text
language plpgsql
as $$
declare
  v_error_message text;
begin
  perform pg_catalog.set_config(
    'pg_temp.fail_account_id',
    (
      select id::text
        from private.point_accounts
       where account_kind = 'user'
         and owner_user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid
    ),
    true
  );

  begin
    insert into private.api_requests (id, actor_id, operation, request_id, payload_hash)
    values (
      'aaaa0000-0000-4000-8000-000000000001'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid,
      'todo1_failed_transfer',
      'aaaa0000-0000-4000-8000-000000000002'::uuid,
      private.hash_payload('{"amount":25,"operation":"todo1_failed_transfer"}'::jsonb)
    );

    perform private.create_point_transfer(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid,
      'todo1_failed_transfer',
      'aaaa0000-0000-4000-8000-000000000002'::uuid,
      'aaaa0000-0000-4000-8000-000000000001'::uuid,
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
           and owner_user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid
      ),
      25
    );
  exception
    when others then
      v_error_message := sqlerrm;
  end;

  return v_error_message;
end;
$$;

create temp table failed_transfer as
select pg_temp.try_failed_transfer() as error_message;

select is(
  (select error_message from failed_transfer),
  'forced credit update failure',
  'create_point_transfer surfaces a caught post-flag failure'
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
  'caught transfer failures do not leave the balance-update bypass enabled'
);

select is(
  (
    select count(*)
      from private.point_transactions
     where actor_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid
       and operation = 'todo1_failed_transfer'
  ),
  0::bigint,
  'failed transfers leak no point_transaction rows'
);

select is(
  (
    select count(*)
      from private.point_entries
     where transaction_id in (
       select id
         from private.point_transactions
        where actor_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid
          and operation = 'todo1_failed_transfer'
     )
  ),
  0::bigint,
  'failed transfers leak no point_entry rows'
);

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'user'
       and owner_user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid
  ),
  0::bigint,
  'failed transfers leave the recipient balance unchanged'
);

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'house_treasury'
       and account_ref = 'house_treasury'
  ),
  1000000000::bigint,
  'failed transfers leave the house treasury balance unchanged'
);

select * from finish();

rollback;
