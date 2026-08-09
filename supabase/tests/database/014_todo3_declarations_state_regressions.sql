begin;

select plan(3);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  (
    '22444444-0000-0000-0000-0000000000a1',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '22444444-0000-0000-0000-0000000000b2',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  );

set local role authenticated;

select set_config('request.jwt.claim.sub', '22444444-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22444444-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('92300000-0000-0000-0000-000000000001') ->> 'code',
  'bootstrapped',
  'owner bootstrap succeeds before state regressions'
);

reset role;

create temp table approved_review as
select public.create_reviewed_declaration(
  '22444444-0000-0000-0000-0000000000a1',
  '今週中にジムへ行く',
  'this_sunday_2359_jst',
  '92300000-0000-0000-0000-000000000010'
) as response;

create temp table past_due_declaration (id uuid) on commit drop;

with do_account as (
  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', 'declaration:regression:past:do', 0)
  returning id
),
no_account as (
  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', 'declaration:regression:past:no', 0)
  returning id
),
inserted as (
  insert into public.declarations (
    id, owner_id, body, deadline_kind, due_at, proof_requirement, status,
    review_reason_code, review_summary, reviewed_at, do_account_id, no_account_id
  )
  select
    '92444444-0000-0000-0000-000000000001'::uuid,
    '22444444-0000-0000-0000-0000000000b2'::uuid,
    '昨日までに提出する',
    'in_3_days'::public.declaration_deadline_kind,
    statement_timestamp() - interval '1 hour',
    'photo_or_document',
    'approved'::public.declaration_state,
    'verifiable',
    'approved for past due regression',
    statement_timestamp() - interval '2 hours',
    do_account.id,
    no_account.id
  from do_account, no_account
  returning id
)
insert into past_due_declaration (id)
select id from inserted;

grant select on approved_review to authenticated;
grant select on past_due_declaration to authenticated;

reset role;
set local role authenticated;

create temp table published_open as
select public.publish_declaration(
  ((select response ->> 'declarationId' from approved_review))::uuid,
  '92300000-0000-0000-0000-000000000011'
) as response;

reset role;

select throws_ok(
  $$
    update public.declarations
       set status = 'settled'
     where id = ((select response ->> 'declarationId' from approved_review))::uuid
  $$,
  '23514',
  'new row for relation "declarations" violates check constraint "declarations_check1"',
  'open declarations cannot be marked settled without the settled-state columns populated'
);

set local role authenticated;

select set_config('request.jwt.claim.sub', '22444444-0000-0000-0000-0000000000b2', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"22444444-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.publish_declaration(
    (select id from past_due_declaration),
    '92300000-0000-0000-0000-000000000012'
  ) ->> 'code',
  'deadline_expired',
  'past-due approved declarations still return deadline_expired'
);

select * from finish();

rollback;
