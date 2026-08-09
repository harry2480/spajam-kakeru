begin;

select plan(9);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('25555555-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('25555555-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('25555555-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '25555555-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"25555555-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94800000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'owner bootstrap succeeds before betting security checks');

select set_config('request.jwt.claim.sub', '25555555-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"25555555-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94800000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'bettor bootstrap succeeds before betting security checks');

select set_config('request.jwt.claim.sub', '25555555-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"25555555-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94800000-0000-0000-0000-000000000003') ->> 'code', 'bootstrapped', 'other viewer bootstrap succeeds before betting security checks');

reset role;
set local role service_role;

create temp table secure_review as
select public.create_reviewed_declaration('25555555-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '94800000-0000-0000-0000-000000000010') as response;

grant select on secure_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '25555555-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"25555555-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(public.publish_declaration(((select response ->> 'declarationId' from secure_review))::uuid, '94800000-0000-0000-0000-000000000020') ->> 'code', 'published', 'owner can publish before private bet visibility checks');

select set_config('request.jwt.claim.sub', '25555555-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"25555555-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);

select is(public.place_bet(((select response ->> 'declarationId' from secure_review))::uuid, 'no', 211, '94800000-0000-0000-0000-000000000030') ->> 'code', 'bet_placed', 'bettor can create one private raw bet for visibility checks');

select throws_ok($$ select * from public.bets $$, 'permission denied for table bets', 'authenticated clients cannot read raw public.bets directly');

select is(
  (select pg_catalog.concat(declaration_id::text, ':', side::text, ':', amount::text) from public.my_bets),
  pg_catalog.concat((select response ->> 'declarationId' from secure_review), ':no:211'),
  'the bettor can read their own raw bet through my_bets only'
);

select set_config('request.jwt.claim.sub', '25555555-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"25555555-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is((select pg_catalog.count(*)::bigint from public.my_bets), 0::bigint, 'owners cannot read other users raw bets through my_bets');

select set_config('request.jwt.claim.sub', '25555555-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"25555555-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);

select is((select pg_catalog.count(*)::bigint from public.my_bets), 0::bigint, 'other authenticated users cannot read third-party raw bets through my_bets');

select * from finish();

rollback;
