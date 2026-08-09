begin;

select plan(23);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('29999999-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('29999999-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('29999999-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('29999999-0000-0000-0000-0000000000d4', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('97000000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'the failing owner bootstraps before the ranking tests');

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('97000000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'the achieving owner bootstraps before the ranking tests');

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('97000000-0000-0000-0000-000000000003') ->> 'code', 'bootstrapped', 'the do-side bettor bootstraps before the ranking tests');

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('97000000-0000-0000-0000-000000000004') ->> 'code', 'bootstrapped', 'the no-side bettor bootstraps before the ranking tests');

reset role;
set local role service_role;

create temp table failing_review as
select public.create_reviewed_declaration('29999999-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '97000000-0000-0000-0000-000000000010') as response;

create temp table achieving_review as
select public.create_reviewed_declaration('29999999-0000-0000-0000-0000000000b2', '金曜までに履歴書を出す', 'this_sunday_2359_jst', '97000000-0000-0000-0000-000000000011') as response;

grant select on failing_review to authenticated;
grant select on achieving_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(
  public.publish_declaration(((select response ->> 'declarationId' from failing_review))::uuid, '97000000-0000-0000-0000-000000000020') ->> 'code',
  'published',
  'the declaration that will fail reaches the floor'
);

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(
  public.publish_declaration(((select response ->> 'declarationId' from achieving_review))::uuid, '97000000-0000-0000-0000-000000000021') ->> 'code',
  'published',
  'the declaration that will succeed reaches the floor'
);

-- do 側の賭け手は achieved の方だけ当てる → 1/2
select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.place_bet(((select response ->> 'declarationId' from failing_review))::uuid, 'do', 150, '97000000-0000-0000-0000-000000000030') ->> 'code', 'bet_placed', 'the do-side bettor backs the declaration that fails');
select is(public.place_bet(((select response ->> 'declarationId' from achieving_review))::uuid, 'do', 150, '97000000-0000-0000-0000-000000000031') ->> 'code', 'bet_placed', 'the do-side bettor backs the declaration that succeeds');

-- no 側の賭け手は failed の方だけ当てる → 1/2
select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);
select is(public.place_bet(((select response ->> 'declarationId' from failing_review))::uuid, 'no', 250, '97000000-0000-0000-0000-000000000032') ->> 'code', 'bet_placed', 'the no-side bettor doubts the declaration that fails');
select is(public.place_bet(((select response ->> 'declarationId' from achieving_review))::uuid, 'no', 250, '97000000-0000-0000-0000-000000000033') ->> 'code', 'bet_placed', 'the no-side bettor doubts the declaration that succeeds');

reset role;
set local role service_role;

insert into storage.objects (bucket_id, name, owner, owner_id, metadata, user_metadata, version)
values (
  'evidence',
  '29999999-0000-0000-0000-0000000000b2/' || (select response ->> 'declarationId' from achieving_review) || '/97000000-0000-0000-0000-000000000040',
  '29999999-0000-0000-0000-0000000000b2'::uuid,
  '29999999-0000-0000-0000-0000000000b2',
  '{"mimetype":"image/jpeg","size":1048576,"contentLength":1048576}'::jsonb,
  '{}'::jsonb,
  '1'
);

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from achieving_review))::uuid,
    '29999999-0000-0000-0000-0000000000b2/' || (select response ->> 'declarationId' from achieving_review) || '/97000000-0000-0000-0000-000000000040',
    '97000000-0000-0000-0000-000000000041'
  ) ->> 'code',
  'evidence_submitted',
  'the achieving owner submits evidence'
);

reset role;

update public.declarations
   set due_at = statement_timestamp() - interval '25 hours'
 where id = ((select response ->> 'declarationId' from failing_review))::uuid;

update public.declarations
   set due_at = statement_timestamp() - interval '1 minute'
 where id = ((select response ->> 'declarationId' from achieving_review))::uuid;

select is(
  (select count(*)::bigint from private.sweep_due_declarations(10) as swept(result)),
  2::bigint,
  'both declarations settle so the rankings have something to aggregate'
);

create temp table handles as
select
  (select handle from public.profiles where id = '29999999-0000-0000-0000-0000000000a1'::uuid) as failing_owner,
  (select handle from public.profiles where id = '29999999-0000-0000-0000-0000000000b2'::uuid) as achieving_owner,
  (select handle from public.profiles where id = '29999999-0000-0000-0000-0000000000c3'::uuid) as do_bettor,
  (select handle from public.profiles where id = '29999999-0000-0000-0000-0000000000d4'::uuid) as no_bettor;

grant select on handles to authenticated;

select is(
  (select settled_bets::bigint from public.bettor_rankings where handle = (select do_bettor from handles)),
  2::bigint,
  'the do-side bettor is counted on both settled declarations'
);

select is(
  (select hit_bets::bigint from public.bettor_rankings where handle = (select do_bettor from handles)),
  1::bigint,
  'the do-side bettor only hit the achieved declaration'
);

select is(
  (select hit_rate from public.bettor_rankings where handle = (select do_bettor from handles)),
  50,
  'the do-side bettor sits at a 50% hit rate'
);

select is(
  (select hit_bets::bigint from public.bettor_rankings where handle = (select no_bettor from handles)),
  1::bigint,
  'the no-side bettor only hit the failed declaration'
);

select is(
  (select achieved_declarations::bigint from public.owner_rankings where handle = (select failing_owner from handles)),
  0::bigint,
  'the failing owner has no achieved declaration'
);

select is(
  (select current_streak::bigint from public.owner_rankings where handle = (select failing_owner from handles)),
  0::bigint,
  'a failure leaves the owner on a zero streak'
);

select is(
  (select achievement_rate from public.owner_rankings where handle = (select achieving_owner from handles)),
  100,
  'the achieving owner sits at a 100% achievement rate'
);

select is(
  (select current_streak::bigint from public.owner_rankings where handle = (select achieving_owner from handles)),
  1::bigint,
  'a single achievement counts as a streak of one'
);

select is(
  (select count(*)::bigint from public.owner_rankings where handle in (select do_bettor from handles) or handle in (select no_bettor from handles)),
  0::bigint,
  'bettors who never declared do not appear in the owner rankings'
);

set local role authenticated;

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);

select is(
  (select hit_rate from public.bettor_rankings where handle = (select do_bettor from handles)),
  50,
  'authenticated clients can read the aggregate rankings'
);

select throws_ok(
  $$ select * from public.bets $$,
  'permission denied for table bets',
  'the rankings do not open up raw bets to authenticated clients'
);

select * from finish();

rollback;
