begin;

select plan(8);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  (
    '22222222-0000-0000-0000-0000000000a1',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '22222222-0000-0000-0000-0000000000b2',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '22222222-0000-0000-0000-0000000000c3',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  );

set local role authenticated;

select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('92100000-0000-0000-0000-000000000001') ->> 'code',
  'bootstrapped',
  'owner bootstrap succeeds before declaration review flows'
);

reset role;
set local role service_role;

create temp table approved_review as
select public.create_reviewed_declaration(
  '22222222-0000-0000-0000-0000000000a1',
  '今週中にジムへ行く',
  'this_sunday_2359_jst',
  '92100000-0000-0000-0000-000000000010'
) as response;

grant select on approved_review to authenticated;

select is(
  (select response ->> 'code' from approved_review),
  'approved',
  'externally verifiable declaration text is approved'
);

select is(
  public.create_reviewed_declaration(
    '22222222-0000-0000-0000-0000000000a1',
    '今週中にジムへ行く',
    'this_sunday_2359_jst',
    '92100000-0000-0000-0000-000000000010'
  )::text,
  (select response::text from approved_review),
  'same review request id and payload replays the stored declaration review response byte-for-byte'
);

select is(
  public.create_reviewed_declaration(
    '22222222-0000-0000-0000-0000000000a1',
    '金曜までに履歴書を出す',
    'this_sunday_2359_jst',
    '92100000-0000-0000-0000-000000000010'
  ) ->> 'code',
  'idempotency_conflict',
  'same review request id with a different payload is rejected as a conflict'
);

select is(
  public.create_reviewed_declaration(
    '22222222-0000-0000-0000-0000000000b2',
    'やる気を出す',
    'in_3_days',
    '92100000-0000-0000-0000-000000000011'
  ) ->> 'code',
  'unverifiable',
  'subjective declaration text is rejected with the unverifiable code'
);

select is(
  public.create_reviewed_declaration(
    '22222222-0000-0000-0000-0000000000a1',
    '金曜までに履歴書を出す',
    'in_3_days',
    '92100000-0000-0000-0000-000000000012'
  ) ->> 'code',
  'duplicate_active_declaration',
  'one actor cannot accumulate a second active declaration before publish or settlement'
);

select is(
  public.create_reviewed_declaration(
    '22222222-0000-0000-0000-0000000000c3',
    '今月末までにレポートを提出する',
    'not_a_deadline',
    '92100000-0000-0000-0000-000000000013'
  ) ->> 'code',
  'invalid_deadline_kind',
  'only the three supported deadline literals are accepted'
);

reset role;
set local role authenticated;

select is(
  (
    select response ->> 'code'
      from public.declaration_cards
      join approved_review on declaration_cards.id = ((approved_review.response ->> 'declarationId'))::uuid
  ),
  null,
  'approved declarations remain invisible on the public card projection before publish'
);

select * from finish();

rollback;
