begin;

select plan(11);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('27777777-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('27777777-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('27777777-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('95000000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'owner bootstrap succeeds before security checks');

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('95000000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'viewer bootstrap succeeds before security checks');

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('95000000-0000-0000-0000-000000000003') ->> 'code', 'bootstrapped', 'other viewer bootstrap succeeds before privacy checks');

reset role;
set local role service_role;

create temp table secure_review as
select public.create_reviewed_declaration('27777777-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '95000000-0000-0000-0000-000000000010') as response;

grant select on secure_review to authenticated;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(public.publish_declaration(((select response ->> 'declarationId' from secure_review))::uuid, '95000000-0000-0000-0000-000000000020') ->> 'code', 'published', 'owner can publish before journal security checks');

create temp table secure_journal as
select public.post_journal(
  ((select response ->> 'declarationId' from secure_review))::uuid,
  '証拠の進捗を共有する',
  '95000000-0000-0000-0000-000000000030'
) as response;

grant select on secure_journal to authenticated;

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);

select is(public.react_to_journal(((select response ->> 'journalId' from secure_journal))::uuid, 'trust', '95000000-0000-0000-0000-000000000040') ->> 'code', 'reaction_set', 'viewer can react before privacy checks');

select throws_ok($$ select * from public.journal_reactions $$, 'permission denied for table journal_reactions', 'authenticated clients cannot read raw journal_reactions');
select throws_ok($$ update public.journals set body = 'tampered' $$, 'permission denied for table journals', 'authenticated clients cannot update immutable raw journals');
select throws_ok($$ delete from public.journals $$, 'permission denied for table journals', 'authenticated clients cannot delete immutable raw journals');

select is(
  (
    select (to_jsonb(declaration_journals) ? 'reactor_id')::text
      from public.declaration_journals
     where id = ((select response ->> 'journalId' from secure_journal))::uuid
  ),
  'false',
  'safe declaration_journals projection never exposes raw reactor_id fields'
);

select is(
  (
    select (to_jsonb(declaration_journals) ? 'owner_id')::text
      from public.declaration_journals
     where id = ((select response ->> 'journalId' from secure_journal))::uuid
  ),
  'false',
  'safe declaration_journals projection does not expose raw owner_id fields'
);

select set_config('request.jwt.claim.sub', '27777777-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"27777777-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);

select is(
  (
    select caller_reaction
      from public.declaration_journals
     where id = ((select response ->> 'journalId' from secure_journal))::uuid
  ),
  null,
  'other viewers never receive another caller''s reaction choice'
);

select * from finish();

rollback;
