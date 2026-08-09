begin;

select plan(9);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('29999999-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('29999999-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('29999999-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select public.bootstrap_points('95200000-0000-0000-0000-000000000001');

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select public.bootstrap_points('95200000-0000-0000-0000-000000000002');

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select public.bootstrap_points('95200000-0000-0000-0000-000000000003');

reset role;
set local role postgres;

create temp table evidence_review as
select public.create_reviewed_declaration('29999999-0000-0000-0000-0000000000a1', '今月末までにレポートを提出する', 'end_of_month_jst', '95200000-0000-0000-0000-000000000010') as response;

grant select on evidence_review to authenticated;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select public.publish_declaration(((select response ->> 'declarationId' from evidence_review))::uuid, '95200000-0000-0000-0000-000000000020');

reset role;
update public.declarations
   set status = 'evidence_submitted'
 where id = ((select response ->> 'declarationId' from evidence_review))::uuid;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

create temp table evidence_journal as
select public.post_journal(
  ((select response ->> 'declarationId' from evidence_review))::uuid,
  '今日は証拠のスクリーンショットを整理した',
  '95200000-0000-0000-0000-000000000030'
) as response;

grant select on evidence_journal to authenticated;
grant select on evidence_journal to postgres;

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);

select is(public.react_to_journal(((select response ->> 'journalId' from evidence_journal))::uuid, 'cheer', '95200000-0000-0000-0000-000000000040') ->> 'code', 'reaction_set', 'first reaction add succeeds');

create temp table replayed_reaction as
select public.react_to_journal(((select response ->> 'journalId' from evidence_journal))::uuid, 'cheer', '95200000-0000-0000-0000-000000000040') as response;

grant select on replayed_reaction to authenticated;

select is((select response::text from replayed_reaction), public.react_to_journal(((select response ->> 'journalId' from evidence_journal))::uuid, 'cheer', '95200000-0000-0000-0000-000000000040')::text, 'same react_to_journal request id and payload replay byte-for-byte');
select is(public.react_to_journal(((select response ->> 'journalId' from evidence_journal))::uuid, 'trust', '95200000-0000-0000-0000-000000000040') ->> 'code', 'idempotency_conflict', 'same reaction request id with a different payload returns idempotency_conflict');
select is(public.react_to_journal(((select response ->> 'journalId' from evidence_journal))::uuid, 'trust', '95200000-0000-0000-0000-000000000041') ->> 'code', 'reaction_replaced', 'different reaction replaces the previous caller reaction');
select is(public.react_to_journal(((select response ->> 'journalId' from evidence_journal))::uuid, 'trust', '95200000-0000-0000-0000-000000000042') ->> 'code', 'reaction_removed', 'same reaction toggles off on the next request');

select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);

select is(public.react_to_journal(((select response ->> 'journalId' from evidence_journal))::uuid, 'doubt', '95200000-0000-0000-0000-000000000043') ->> 'code', 'reaction_set', 'a second caller can add an independent reaction');
select is((select pg_catalog.concat(cheer_count, ':', doubt_count, ':', free_count, ':', trust_count, ':', version) from public.declaration_journals where id = ((select response ->> 'journalId' from evidence_journal))::uuid), '0:1:0:0:5', 'reaction aggregates and version reflect add/replace/remove activity without double count');

reset role;
set local role postgres;
select is((select pg_catalog.count(*)::bigint from public.journal_reactions where journal_id = ((select response ->> 'journalId' from evidence_journal))::uuid), 1::bigint, 'reaction replay and replace still leave one raw reaction row');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '29999999-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"29999999-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is((select caller_reaction from public.declaration_journals where id = ((select response ->> 'journalId' from evidence_journal))::uuid), 'doubt', 'safe journal projection returns only the caller reaction for the current viewer');

select * from finish();

rollback;
