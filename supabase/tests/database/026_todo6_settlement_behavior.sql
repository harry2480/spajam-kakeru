begin;

select plan(16);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('27777777-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('27777777-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('27777777-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('95000000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'owner bootstrap succeeds before settlement tests');

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('95000000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'alice bettor bootstrap succeeds before settlement tests');

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('95000000-0000-0000-0000-000000000003') ->> 'code', 'bootstrapped', 'bob bettor bootstrap succeeds before settlement tests');

reset role;
set local role service_role;

create temp table settlement_review as
select public.create_reviewed_declaration('27777777-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '95000000-0000-0000-0000-000000000010') as response;

grant select on settlement_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(
  public.publish_declaration(((select response ->> 'declarationId' from settlement_review))::uuid, '95000000-0000-0000-0000-000000000020') ->> 'code',
  'published',
  'owner can publish before settlement tests'
);

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.place_bet(((select response ->> 'declarationId' from settlement_review))::uuid, 'do', 137, '95000000-0000-0000-0000-000000000030') ->> 'code', 'bet_placed', 'alice bettor can place the winning do bet');

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.place_bet(((select response ->> 'declarationId' from settlement_review))::uuid, 'no', 263, '95000000-0000-0000-0000-000000000031') ->> 'code', 'bet_placed', 'bob bettor can place the losing no bet');

reset role;
set local role service_role;

insert into storage.objects (bucket_id, name, owner, owner_id, metadata, user_metadata, version)
values (
  'evidence',
  '27777777-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from settlement_review) || '/95000000-0000-0000-0000-000000000040',
  '27777777-0000-0000-0000-0000000000a1'::uuid,
  '27777777-0000-0000-0000-0000000000a1',
  '{"mimetype":"image/jpeg","size":1048576,"contentLength":1048576}'::jsonb,
  '{}'::jsonb,
  '1'
);

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from settlement_review))::uuid,
    '27777777-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from settlement_review) || '/95000000-0000-0000-0000-000000000040',
    '95000000-0000-0000-0000-000000000041'
  ) ->> 'code',
  'evidence_submitted',
  'owner can submit evidence before settlement'
);

reset role;
set local role service_role;

create temp table first_settlement as
select public.settle_declaration(
  ((select response ->> 'declarationId' from settlement_review))::uuid,
  'achieved',
  'deterministic test outcome',
  '95000000-0000-0000-0000-000000000050'
) as response;

grant select on first_settlement to authenticated;

select is((select response ->> 'code' from first_settlement), 'settled', 'service role can settle an achieved declaration exactly once');

select is((select response ->> 'outcome' from first_settlement), 'achieved', 'settle_declaration returns the achieved outcome');

reset role;

select is((select balance::bigint from private.point_accounts where owner_user_id = '27777777-0000-0000-0000-0000000000b2'::uuid), 1409::bigint, 'alice bettor final balance is 1409 after a 346 payout');

select is((select balance::bigint from private.point_accounts where owner_user_id = '27777777-0000-0000-0000-0000000000c3'::uuid), 937::bigint, 'bob bettor final balance is 937 after the losing no stake');

set local role authenticated;

select is((select response ->> 'topNoBettorId' from first_settlement), '27777777-0000-0000-0000-0000000000c3', 'settlement returns bob as the top doubter for an achieved result');

reset role;

select is((select count(*)::bigint from public.declaration_results where declaration_id = ((select response ->> 'declarationId' from settlement_review))::uuid), 1::bigint, 'settlement writes exactly one result row');

select is((select coalesce(sum(amount), 0)::bigint from private.point_entries where transaction_id = ((select response ->> 'transactionId' from first_settlement))::uuid), 0::bigint, 'settlement ledger entries stay zero-sum');

select is((select coalesce(sum(amount), 0)::bigint from private.point_entries where transaction_id = ((select response ->> 'transactionId' from first_settlement))::uuid and account_id = (select id from private.point_accounts where account_kind = 'house_treasury' and account_ref = 'house_treasury')), 254::bigint, 'house receives winner share plus dust as 254 settlement points');

set local role service_role;

select is(
  public.settle_declaration(
    ((select response ->> 'declarationId' from settlement_review))::uuid,
    'achieved',
    'deterministic test outcome',
    '95000000-0000-0000-0000-000000000051'
  )::text,
  (select response::text from first_settlement),
  'repeated settlement returns the stored result without double-paying'
);

select * from finish();

rollback;
