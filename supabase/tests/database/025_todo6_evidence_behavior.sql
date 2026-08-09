begin;

select plan(12);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('26666666-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('26666666-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94900000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'owner bootstrap succeeds before evidence submission tests');

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94900000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'other user bootstrap succeeds before evidence submission tests');

reset role;
set local role service_role;

create temp table owner_review as
select public.create_reviewed_declaration('26666666-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '94900000-0000-0000-0000-000000000010') as response;

grant select on owner_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(
  public.publish_declaration(((select response ->> 'declarationId' from owner_review))::uuid, '94900000-0000-0000-0000-000000000020') ->> 'code',
  'published',
  'owner can publish before evidence submission tests'
);

reset role;
set local role service_role;

insert into storage.objects (bucket_id, name, owner, owner_id, metadata, user_metadata, version)
values (
  'evidence',
  '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000030',
  '26666666-0000-0000-0000-0000000000a1'::uuid,
  '26666666-0000-0000-0000-0000000000a1',
  '{"mimetype":"image/jpeg","size":1048576,"contentLength":1048576}'::jsonb,
  '{}'::jsonb,
  '1'
);

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from owner_review))::uuid,
    '26666666-0000-0000-0000-0000000000a1/not-the-declaration/94900000-0000-0000-0000-000000000030',
    '94900000-0000-0000-0000-000000000032'
  ) ->> 'code',
  'invalid_object_path',
  'submit_evidence rejects object paths outside the declaration prefix'
);

select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from owner_review))::uuid,
    '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000199',
    '94900000-0000-0000-0000-000000000033'
  ) ->> 'code',
  'object_not_found',
  'submit_evidence rejects missing storage objects'
);

create temp table owner_submit as
select public.submit_evidence(
  ((select response ->> 'declarationId' from owner_review))::uuid,
  '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000030',
  '94900000-0000-0000-0000-000000000031'
) as response;

grant select on owner_submit to authenticated;

select is((select response ->> 'code' from owner_submit), 'evidence_submitted', 'owner can submit one valid private evidence object');

select is(
  (select response ->> 'objectPath' from owner_submit),
  '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000030',
  'submit_evidence returns the immutable stored object path'
);

reset role;

select is(
  (select status::text from public.declarations where id = ((select response ->> 'declarationId' from owner_review))::uuid),
  'evidence_submitted',
  'submit_evidence closes the declaration by moving it to evidence_submitted'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from owner_review))::uuid,
    '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000030',
    '94900000-0000-0000-0000-000000000031'
  )::text,
  (select response::text from owner_submit),
  'same submit_evidence request id and payload replay the stored response byte-for-byte'
);

select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from owner_review))::uuid,
    '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000099',
    '94900000-0000-0000-0000-000000000031'
  ) ->> 'code',
  'idempotency_conflict',
  'same request id with a different object path returns idempotency_conflict'
);

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);

select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from owner_review))::uuid,
    '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000030',
    '94900000-0000-0000-0000-000000000034'
  ) ->> 'code',
  'forbidden_owner',
  'non-owners cannot submit evidence for another declaration'
);

reset role;
update public.declarations
   set due_at = statement_timestamp() - interval '25 hours'
 where id = ((select response ->> 'declarationId' from owner_review))::uuid;

set local role authenticated;
select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from owner_review))::uuid,
    '26666666-0000-0000-0000-0000000000a1/' || (select response ->> 'declarationId' from owner_review) || '/94900000-0000-0000-0000-000000000030',
    '94900000-0000-0000-0000-000000000035'
  ) ->> 'code',
  'invalid_state',
  'already submitted declarations reject a second submission even after the grace boundary moves'
);

select * from finish();

rollback;
