begin;

select plan(9);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values (
  '22555555-0000-0000-0000-0000000000a1',
  'authenticated',
  'authenticated',
  '{"provider":"anonymous","providers":["anonymous"]}',
  '{}',
  true
);

set local role authenticated;

select set_config('request.jwt.claim.sub', '22555555-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22555555-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('92400000-0000-0000-0000-000000000001') ->> 'code',
  'bootstrapped',
  'owner bootstrap succeeds before treasury regressions'
);

reset role;

create temp table low_treasury_approved (id uuid) on commit drop;

with do_account as (
  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', 'declaration:regression:low:do', 0)
  returning id
),
no_account as (
  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', 'declaration:regression:low:no', 0)
  returning id
),
inserted as (
  insert into public.declarations (
    id, owner_id, body, deadline_kind, due_at, proof_requirement, status,
    review_reason_code, review_summary, reviewed_at, do_account_id, no_account_id
  )
  select
    '92555555-0000-0000-0000-000000000001'::uuid,
    '22555555-0000-0000-0000-0000000000a1'::uuid,
    '来週までに提出する',
    'end_of_month_jst'::public.declaration_deadline_kind,
    statement_timestamp() + interval '1 day',
    'photo_or_document',
    'approved'::public.declaration_state,
    'verifiable',
    'approved for low treasury regression',
    statement_timestamp() - interval '1 minute',
    do_account.id,
    no_account.id
  from do_account, no_account
  returning id
)
insert into low_treasury_approved (id)
select id from inserted;

grant select on low_treasury_approved to authenticated;

select set_config('private.allow_balance_update', 'on', true);

update private.point_accounts
   set balance = 199,
       updated_at = statement_timestamp()
 where account_kind = 'house_treasury'
   and account_ref = 'house_treasury';

select set_config('private.allow_balance_update', 'off', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '22555555-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22555555-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.publish_declaration(
    (select id from low_treasury_approved),
    '92400000-0000-0000-0000-000000000022'
  ) ->> 'code',
  'treasury_exhausted',
  'low treasury returns stable treasury_exhausted instead of raising raw SQLSTATE'
);

reset role;

select set_config('private.allow_balance_update', 'on', true);

update private.point_accounts
   set balance = 200,
       updated_at = statement_timestamp()
 where account_kind = 'house_treasury'
   and account_ref = 'house_treasury';

select set_config('private.allow_balance_update', 'off', true);

reset role;

create temp table helper_failure_capture (
  sqlstate text,
  guard_setting text
) on commit drop;

create or replace function public.raise_publish_seed_regression()
returns trigger
language plpgsql
as $$
begin
  if old.account_ref = 'declaration:regression:low:no' then
    raise exception 'regression no account update failure'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger point_accounts_publish_seed_regression
before update on private.point_accounts
for each row
execute function public.raise_publish_seed_regression();

do $$
declare
  v_api_request_id uuid;
  v_do_account_id uuid;
  v_house_account_id uuid;
  v_no_account_id uuid;
begin
  select id
    into v_house_account_id
    from private.point_accounts
   where account_kind = 'house_treasury'
     and account_ref = 'house_treasury';

  select id, do_account_id, no_account_id
    into strict v_api_request_id, v_do_account_id, v_no_account_id
    from (
      select api_requests.id, declarations.do_account_id, declarations.no_account_id
        from private.api_requests as api_requests
        join public.declarations as declarations
          on declarations.id = (select id from low_treasury_approved)
       where api_requests.actor_id = '22555555-0000-0000-0000-0000000000a1'::uuid
         and api_requests.operation = 'publish_declaration'
         and api_requests.request_id = '92400000-0000-0000-0000-000000000022'::uuid
    ) as helper_context;

  begin
    perform private.publish_declaration_seed_transaction(
      '22555555-0000-0000-0000-0000000000a1'::uuid,
      '92400000-0000-0000-0000-000000000099'::uuid,
      v_api_request_id,
      v_house_account_id,
      v_do_account_id,
      v_no_account_id,
      100
    );
  exception
    when others then
      insert into helper_failure_capture (sqlstate, guard_setting)
      values (sqlstate, current_setting('private.allow_balance_update', true));
  end;
end;
$$;

drop trigger point_accounts_publish_seed_regression on private.point_accounts;
drop function public.raise_publish_seed_regression();

select is(
  (select sqlstate from helper_failure_capture),
  'P0001',
  'forced helper failure triggers inside the post-enable update section'
);

select isnt(
  (select guard_setting from helper_failure_capture),
  'on',
  'forced helper failure leaves private.allow_balance_update reset in the same session'
);

select throws_ok(
  $$
    update private.point_accounts
       set balance = balance + 1,
           updated_at = statement_timestamp()
     where account_kind = 'house_treasury'
       and account_ref = 'house_treasury'
  $$,
  'point_accounts.balance may only change through the ledger transfer path',
  'forced helper failure does not leak the guard to raw balance updates in the same session'
);

select is(
  (
    select balance::bigint
      from private.point_accounts
     where account_kind = 'house_treasury'
       and account_ref = 'house_treasury'
  ),
  200::bigint,
  'forced helper failure leaves the house balance unchanged'
);

select is(
  (
    select pg_catalog.concat(do_account.balance, ':', no_account.balance)
      from private.point_accounts as do_account
      join private.point_accounts as no_account
        on no_account.account_ref = 'declaration:regression:low:no'
     where do_account.account_ref = 'declaration:regression:low:do'
  ),
  '0:0',
  'forced helper failure leaves do/no escrow balances unchanged'
);

select is(
  (
    select pg_catalog.count(*)::bigint
      from private.point_transactions
     where actor_id = '22555555-0000-0000-0000-0000000000a1'
       and request_id = '92400000-0000-0000-0000-000000000099'
  ),
  0::bigint,
  'forced helper failure leaves zero transactions for the failing request'
);

select is(
  (
    select pg_catalog.count(*)::bigint
      from private.point_entries
     where transaction_id in (
       select id
         from private.point_transactions
        where actor_id = '22555555-0000-0000-0000-0000000000a1'
          and request_id = '92400000-0000-0000-0000-000000000099'
     )
  ),
  0::bigint,
  'forced helper failure leaves zero entries for the failing request'
);

select * from finish();

rollback;
