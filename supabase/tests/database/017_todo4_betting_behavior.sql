begin;

select plan(25);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('24444444-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('24444444-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('24444444-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('24444444-0000-0000-0000-0000000000d4', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94700000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'alice bootstrap succeeds before betting flows');

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94700000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'bob bootstrap succeeds before betting flows');

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94700000-0000-0000-0000-000000000003') ->> 'code', 'bootstrapped', 'carol bootstrap succeeds before betting flows');

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94700000-0000-0000-0000-000000000004') ->> 'code', 'bootstrapped', 'dave bootstrap succeeds before balance-boundary bets');

reset role;
set local role service_role;

create temp table bob_review as
select public.create_reviewed_declaration('24444444-0000-0000-0000-0000000000b2', '今週中にジムへ行く', 'this_sunday_2359_jst', '94700000-0000-0000-0000-000000000010') as response;

create temp table carol_review as
select public.create_reviewed_declaration('24444444-0000-0000-0000-0000000000c3', '今月末までにレポートを提出する', 'end_of_month_jst', '94700000-0000-0000-0000-000000000011') as response;

create temp table dave_review as
select public.create_reviewed_declaration('24444444-0000-0000-0000-0000000000d4', '来週までに提出する', 'in_3_days', '94700000-0000-0000-0000-000000000012') as response;

grant select on bob_review to authenticated;
grant select on carol_review to authenticated;
grant select on dave_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);

select is(
  public.publish_declaration(((select response ->> 'declarationId' from bob_review))::uuid, '94700000-0000-0000-0000-000000000020') ->> 'code',
  'published',
  'bob can publish his approved declaration before bets'
);

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);

select is(
  public.publish_declaration(((select response ->> 'declarationId' from carol_review))::uuid, '94700000-0000-0000-0000-000000000021') ->> 'code',
  'published',
  'carol can publish her approved declaration before error-path bets'
);

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);

select is(
  public.publish_declaration(((select response ->> 'declarationId' from dave_review))::uuid, '94700000-0000-0000-0000-000000000022') ->> 'code',
  'published',
  'dave can publish his approved declaration before overbalance checks'
);

reset role;

update public.declarations
   set due_at = statement_timestamp() - interval '1 minute'
 where id = ((select response ->> 'declarationId' from carol_review))::uuid;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

create temp table alice_bet as
select public.place_bet(((select response ->> 'declarationId' from bob_review))::uuid, 'do', 137, '94700000-0000-0000-0000-000000000030') as response;

grant select on alice_bet to authenticated;

select is((select response ->> 'code' from alice_bet), 'bet_placed', 'alice can place a do bet on another user declaration');

select is(
  public.place_bet(((select response ->> 'declarationId' from bob_review))::uuid, 'do', 137, '94700000-0000-0000-0000-000000000030')::text,
  (select response::text from alice_bet),
  'same place_bet request id and payload replay the stored response byte-for-byte'
);

reset role;

select is(
  (select pg_catalog.count(*)::bigint from public.bets where declaration_id = ((select response ->> 'declarationId' from bob_review))::uuid and bettor_id = '24444444-0000-0000-0000-0000000000a1'::uuid),
  1::bigint,
  'same request replay leaves exactly one bet row'
);

select is(
  (select balance::bigint from private.point_accounts where owner_user_id = '24444444-0000-0000-0000-0000000000a1'::uuid),
  1063::bigint,
  'alice 1200 -> do 137 leaves final balance 1063'
);

select is(
  (select pg_catalog.concat(do_points, ':', no_points, ':', do_count, ':', no_count, ':', version) from public.declaration_stats where declaration_id = ((select response ->> 'declarationId' from bob_review))::uuid),
  '237:100:1:0:2',
  'bet updates aggregate pools, counts, and version in the same transaction'
);

select is(
  (select pg_catalog.concat(do_account.balance, ':', no_account.balance) from private.point_accounts as do_account join private.point_accounts as no_account on no_account.id = (select no_account_id from public.declarations where id = ((select response ->> 'declarationId' from bob_review))::uuid) where do_account.id = (select do_account_id from public.declarations where id = ((select response ->> 'declarationId' from bob_review))::uuid)),
  '237:100',
  'bet credits only the selected do escrow while preserving the opposite seed amount'
);

select is(
  (select pg_catalog.count(*)::bigint from private.point_entries where transaction_id = ((select response ->> 'transactionId' from alice_bet))::uuid),
  2::bigint,
  'bet records one balanced ledger transfer with exactly two entries'
);

select is(
  (select pg_catalog.string_agg(amount::text, ',' order by amount) from private.point_entries where transaction_id = ((select response ->> 'transactionId' from alice_bet))::uuid),
  '-137,137',
  'bet ledger entries debit alice and credit the selected escrow by the same amount'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(
  public.place_bet(((select response ->> 'declarationId' from carol_review))::uuid, 'no', 138, '94700000-0000-0000-0000-000000000030') ->> 'code',
  'idempotency_conflict',
  'same request id with a different betting payload returns idempotency_conflict'
);

select is(public.place_bet(((select response ->> 'declarationId' from carol_review))::uuid, 'no', 0, '94700000-0000-0000-0000-000000000031') ->> 'code', 'invalid_amount', 'zero bet amount is rejected');
select is(public.place_bet(((select response ->> 'declarationId' from carol_review))::uuid, 'no', -1, '94700000-0000-0000-0000-000000000032') ->> 'code', 'invalid_amount', 'negative bet amount is rejected');
select is(public.place_bet(((select response ->> 'declarationId' from carol_review))::uuid, 'no', 1.5, '94700000-0000-0000-0000-000000000033') ->> 'code', 'invalid_amount', 'fractional bet amount is rejected with a stable code');
select is(public.place_bet(((select response ->> 'declarationId' from carol_review))::uuid, 'maybe', 50, '94700000-0000-0000-0000-000000000038') ->> 'code', 'invalid_side', 'unknown bet side is rejected with a stable invalid_side code');
select is((public.place_bet(((select response ->> 'declarationId' from carol_review))::uuid, 'maybe', 50, '94700000-0000-0000-0000-000000000039') -> 'side')::text, 'null', 'invalid_side responses normalize side to null for typed payload compatibility');
select is(public.place_bet(((select response ->> 'declarationId' from dave_review))::uuid, 'no', 1064, '94700000-0000-0000-0000-000000000034') ->> 'code', 'insufficient_balance', 'overbalance bet is rejected without overdrawing the user');

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);

select is(public.place_bet(((select response ->> 'declarationId' from bob_review))::uuid, 'no', 50, '94700000-0000-0000-0000-000000000035') ->> 'code', 'forbidden_owner', 'owners cannot bet on their own declarations');

select set_config('request.jwt.claim.sub', '24444444-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"24444444-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(public.place_bet(((select response ->> 'declarationId' from bob_review))::uuid, 'no', 25, '94700000-0000-0000-0000-000000000036') ->> 'code', 'already_bet', 'one user can only place one bet per declaration');
select is(public.place_bet(((select response ->> 'declarationId' from carol_review))::uuid, 'no', 25, '94700000-0000-0000-0000-000000000037') ->> 'code', 'deadline_expired', 'closed declarations reject new bets after due_at');

select * from finish();

rollback;
