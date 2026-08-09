begin;

select plan(22);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('28888888-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('28888888-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('28888888-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('28888888-0000-0000-0000-0000000000d4', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('96000000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'abandoning owner bootstraps before the sweep tests');

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('96000000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'evidence owner bootstraps before the sweep tests');

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('96000000-0000-0000-0000-000000000003') ->> 'code', 'bootstrapped', 'the do-side bettor bootstraps before the sweep tests');

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('96000000-0000-0000-0000-000000000004') ->> 'code', 'bootstrapped', 'the no-side bettor bootstraps before the sweep tests');

reset role;
set local role service_role;

-- 宣言は 1 人 1 本までなので、2 つの終端状態はそれぞれ別のオーナーで作る
create temp table abandoned_review as
select public.create_reviewed_declaration('28888888-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '96000000-0000-0000-0000-000000000010') as response;

create temp table evidenced_review as
select public.create_reviewed_declaration('28888888-0000-0000-0000-0000000000b2', '金曜までに履歴書を出す', 'this_sunday_2359_jst', '96000000-0000-0000-0000-000000000011') as response;

grant select on abandoned_review to authenticated;
grant select on evidenced_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(
  public.publish_declaration(((select response ->> 'declarationId' from abandoned_review))::uuid, '96000000-0000-0000-0000-000000000020') ->> 'code',
  'published',
  'the abandoned declaration reaches the floor'
);

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(
  public.publish_declaration(((select response ->> 'declarationId' from evidenced_review))::uuid, '96000000-0000-0000-0000-000000000021') ->> 'code',
  'published',
  'the evidenced declaration reaches the floor'
);

-- 両方の宣言で do / no の双方に実際の賭け手を置き、勝ち側が seed だけにならないようにする
select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(
  public.place_bet(((select response ->> 'declarationId' from abandoned_review))::uuid, 'do', 150, '96000000-0000-0000-0000-000000000030') ->> 'code',
  'bet_placed',
  'a do-side bettor is exposed on the abandoned declaration'
);
select is(
  public.place_bet(((select response ->> 'declarationId' from evidenced_review))::uuid, 'do', 150, '96000000-0000-0000-0000-000000000031') ->> 'code',
  'bet_placed',
  'a do-side bettor is exposed on the evidenced declaration'
);

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);
select is(
  public.place_bet(((select response ->> 'declarationId' from abandoned_review))::uuid, 'no', 250, '96000000-0000-0000-0000-000000000032') ->> 'code',
  'bet_placed',
  'a no-side bettor is exposed on the abandoned declaration'
);
select is(
  public.place_bet(((select response ->> 'declarationId' from evidenced_review))::uuid, 'no', 250, '96000000-0000-0000-0000-000000000033') ->> 'code',
  'bet_placed',
  'a no-side bettor is exposed on the evidenced declaration'
);

reset role;
set local role service_role;

insert into storage.objects (bucket_id, name, owner, owner_id, metadata, user_metadata, version)
values (
  'evidence',
  '28888888-0000-0000-0000-0000000000b2/' || (select response ->> 'declarationId' from evidenced_review) || '/96000000-0000-0000-0000-000000000040',
  '28888888-0000-0000-0000-0000000000b2'::uuid,
  '28888888-0000-0000-0000-0000000000b2',
  '{"mimetype":"image/jpeg","size":1048576,"contentLength":1048576}'::jsonb,
  '{}'::jsonb,
  '1'
);

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(
  public.submit_evidence(
    ((select response ->> 'declarationId' from evidenced_review))::uuid,
    '28888888-0000-0000-0000-0000000000b2/' || (select response ->> 'declarationId' from evidenced_review) || '/96000000-0000-0000-0000-000000000040',
    '96000000-0000-0000-0000-000000000041'
  ) ->> 'code',
  'evidence_submitted',
  'the evidenced owner submits but never presses judge'
);

reset role;

-- 片方は猶予 24h 超えの放置、もう片方は証拠あり・締切超過で本人が判定しないまま
update public.declarations
   set due_at = statement_timestamp() - interval '25 hours'
 where id = ((select response ->> 'declarationId' from abandoned_review))::uuid;

update public.declarations
   set due_at = statement_timestamp() - interval '1 minute'
 where id = ((select response ->> 'declarationId' from evidenced_review))::uuid;

create temp table sweep_run as
select * from private.sweep_due_declarations(10) as swept(result);

select is(
  (select count(*)::bigint from sweep_run),
  2::bigint,
  'one sweep picks up both stuck declarations'
);

select is(
  (select result ->> 'outcome' from sweep_run where (result ->> 'declarationId') = (select response ->> 'declarationId' from abandoned_review)),
  'failed',
  'a declaration abandoned past the grace window settles as failed'
);

select is(
  (select result ->> 'outcome' from sweep_run where (result ->> 'declarationId') = (select response ->> 'declarationId' from evidenced_review)),
  'achieved',
  'a declaration with evidence past the deadline settles as achieved'
);

select is(
  (select count(distinct result ->> 'code')::bigint from sweep_run),
  1::bigint,
  'every swept declaration reports the same code'
);

select is(
  (select distinct result ->> 'code' from sweep_run),
  'settled',
  'the sweep reports settle_declaration success rather than a stable error code'
);

select is(
  (select count(*)::bigint from public.declarations
    where id in (
      ((select response ->> 'declarationId' from abandoned_review))::uuid,
      ((select response ->> 'declarationId' from evidenced_review))::uuid
    )
      and status = 'settled'),
  2::bigint,
  'both declarations end in the settled state'
);

select is(
  (select count(*)::bigint from public.declaration_results
    where declaration_id in (
      ((select response ->> 'declarationId' from abandoned_review))::uuid,
      ((select response ->> 'declarationId' from evidenced_review))::uuid
    )),
  2::bigint,
  'the sweep writes exactly one result row per declaration'
);

select is(
  (select coalesce(sum(amount), 0)::bigint from private.point_entries
    where transaction_id in (
      select transaction_id from public.declaration_results
       where declaration_id in (
         ((select response ->> 'declarationId' from abandoned_review))::uuid,
         ((select response ->> 'declarationId' from evidenced_review))::uuid
       )
    )),
  0::bigint,
  'sweep settlements stay zero-sum in the ledger'
);

-- 二度目の掃除で拾い直さない（= 二重配当しない）
select is(
  (select count(*)::bigint from private.sweep_due_declarations(10) as swept(result)),
  0::bigint,
  'a second sweep finds nothing because settled declarations no longer match'
);

set local role service_role;

select is(
  (select count(*)::bigint from public.sweep_due_declarations(10) as swept(result)),
  0::bigint,
  'service_role can drive the sweep through the public wrapper'
);

reset role;
set local role authenticated;

select throws_ok(
  $$ select * from public.sweep_due_declarations(10) $$,
  'permission denied for function sweep_due_declarations',
  'authenticated clients cannot drive settlement themselves'
);

select * from finish();

rollback;
