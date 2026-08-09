begin;

select plan(18);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('26666666-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('26666666-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('26666666-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('26666666-0000-0000-0000-0000000000d4', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('26666666-0000-0000-0000-0000000000e5', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94900000-0000-0000-0000-000000000001') ->> 'code', 'bootstrapped', 'owner bootstrap succeeds before journal flows');

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94900000-0000-0000-0000-000000000002') ->> 'code', 'bootstrapped', 'viewer bootstrap succeeds before reaction flows');

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94900000-0000-0000-0000-000000000003') ->> 'code', 'bootstrapped', 'settled owner bootstrap succeeds before journal state checks');

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94900000-0000-0000-0000-000000000004') ->> 'code', 'bootstrapped', 'first viewer bootstrap succeeds before reaction flows');

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000e5', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000e5","role":"authenticated","is_anonymous":true}', true);
select is(public.bootstrap_points('94900000-0000-0000-0000-000000000005') ->> 'code', 'bootstrapped', 'second viewer bootstrap succeeds before aggregate checks');

reset role;
set local role postgres;

create temp table open_review as
select public.create_reviewed_declaration('26666666-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '94900000-0000-0000-0000-000000000010') as response;

create temp table evidence_review as
select public.create_reviewed_declaration('26666666-0000-0000-0000-0000000000b2', '今月末までにレポートを提出する', 'end_of_month_jst', '94900000-0000-0000-0000-000000000011') as response;

create temp table settled_review as
select public.create_reviewed_declaration('26666666-0000-0000-0000-0000000000c3', '来週までに提出する', 'in_3_days', '94900000-0000-0000-0000-000000000012') as response;

grant select on open_review to authenticated;
grant select on evidence_review to authenticated;
grant select on settled_review to authenticated;

reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

select is(public.publish_declaration(((select response ->> 'declarationId' from open_review))::uuid, '94900000-0000-0000-0000-000000000020') ->> 'code', 'published', 'owner can publish the first declaration before journals');
select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);
select is(public.publish_declaration(((select response ->> 'declarationId' from evidence_review))::uuid, '94900000-0000-0000-0000-000000000021') ->> 'code', 'published', 'owner can publish the second declaration before evidence-submitted journals');
select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);
select is(public.publish_declaration(((select response ->> 'declarationId' from settled_review))::uuid, '94900000-0000-0000-0000-000000000022') ->> 'code', 'published', 'owner can publish the third declaration before settled-state checks');

reset role;
update public.declarations
   set status = 'evidence_submitted'
 where id = ((select response ->> 'declarationId' from evidence_review))::uuid;

update public.declarations
   set status = 'evidence_submitted'
 where id = ((select response ->> 'declarationId' from settled_review))::uuid;

update public.declarations
   set status = 'settled', settled_at = statement_timestamp()
 where id = ((select response ->> 'declarationId' from settled_review))::uuid;

insert into public.journals (declaration_id, owner_id, body, created_at)
values
  (
    ((select response ->> 'declarationId' from settled_review))::uuid,
    '26666666-0000-0000-0000-0000000000c3'::uuid,
    '境界テスト 23:59 JST',
    '2026-08-09T14:59:59+00:00'::timestamptz
  ),
  (
    ((select response ->> 'declarationId' from open_review))::uuid,
    '26666666-0000-0000-0000-0000000000a1'::uuid,
    '境界テスト 00:00 JST',
    '2026-08-09T15:00:00+00:00'::timestamptz
  );

select is(
  (
    select journal_date_jst::text
      from public.journals
     where body = '境界テスト 23:59 JST'
  ),
  '2026-08-09',
  'journal_date_jst stays on the same day before JST midnight'
);

select is(
  (
    select journal_date_jst::text
      from public.journals
     where body = '境界テスト 00:00 JST'
  ),
  '2026-08-10',
  'journal_date_jst rolls forward exactly at JST midnight'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);

create temp table open_journal as
select public.post_journal(
  ((select response ->> 'declarationId' from open_review))::uuid,
  '今日は作業ログを共有する',
  '94900000-0000-0000-0000-000000000030'
) as response;

grant select on open_journal to authenticated;

select is((select response ->> 'code' from open_journal), 'journal_posted', 'owner can post one journal on an open declaration');

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000b2', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}', true);

create temp table evidence_journal as
select public.post_journal(
  ((select response ->> 'declarationId' from evidence_review))::uuid,
  '今日は証拠のスクリーンショットを整理した',
  '94900000-0000-0000-0000-000000000034'
) as response;

grant select on evidence_journal to authenticated;
grant select on evidence_journal to service_role;

select is((select response ->> 'code' from evidence_journal), 'journal_posted', 'owner can post one journal on an evidence-submitted declaration');

select is(
  public.post_journal(
    ((select response ->> 'declarationId' from evidence_review))::uuid,
    '今日は証拠のスクリーンショットを整理した',
    '94900000-0000-0000-0000-000000000034'
  )::text,
  (select response::text from evidence_journal),
  'same post_journal request id and payload replay byte-for-byte'
);

select is(
  public.post_journal(
    ((select response ->> 'declarationId' from evidence_review))::uuid,
    '違う本文',
    '94900000-0000-0000-0000-000000000034'
  ) ->> 'code',
  'idempotency_conflict',
  'same post_journal request id with a different payload returns idempotency_conflict'
);

select is(
  public.post_journal(
    ((select response ->> 'declarationId' from evidence_review))::uuid,
    '同じ日の2本目',
    '94900000-0000-0000-0000-000000000031'
  ) ->> 'code',
  'journal_already_exists_for_day',
  'one declaration can store only one journal per JST day'
);

select is(
  public.post_journal(
    ((select response ->> 'declarationId' from open_review))::uuid,
    repeat('あ', 501),
    '94900000-0000-0000-0000-000000000032'
  ) ->> 'code',
  'invalid_body',
  'body length 501 is rejected with a stable code'
);

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000c3', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000c3","role":"authenticated","is_anonymous":true}', true);

select is(
  public.post_journal(
    ((select response ->> 'declarationId' from settled_review))::uuid,
    '精算済みの宣言には追記できない',
    '94900000-0000-0000-0000-000000000033'
  ) ->> 'code',
  'invalid_state',
  'settled declarations reject new journal posts'
);

select set_config('request.jwt.claim.sub', '26666666-0000-0000-0000-0000000000d4', true);
select set_config('request.jwt.claims', '{"sub":"26666666-0000-0000-0000-0000000000d4","role":"authenticated","is_anonymous":true}', true);

select is(
  public.post_journal(
    ((select response ->> 'declarationId' from open_review))::uuid,
    '他人の宣言に書こうとする',
    '94900000-0000-0000-0000-000000000035'
  ) ->> 'code',
  'forbidden_owner',
  'only the declaration owner can post a journal'
);

select * from finish();

rollback;
