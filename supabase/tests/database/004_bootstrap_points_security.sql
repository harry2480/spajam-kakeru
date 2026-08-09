begin;

select plan(5);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values (
  '11111111-1111-1111-1111-111111111111',
  'authenticated',
  'authenticated',
  '{"provider":"anonymous","providers":["anonymous"]}',
  '{}',
  true
);

set local role authenticated;

select throws_ok(
  $$ select count(*) from private.point_accounts $$,
  'permission denied for schema private',
  'authenticated cannot enumerate private accounts directly'
);

select throws_ok(
  $$ update private.point_accounts set balance = balance + 1, updated_at = statement_timestamp() where account_kind = 'house_treasury' $$,
  'permission denied for schema private',
  'authenticated cannot mutate balances directly'
);

select throws_ok(
  $$ select private.register_api_request('11111111-1111-1111-1111-111111111111'::uuid, 'forged_transfer', '22222222-2222-2222-2222-222222222222'::uuid, '{}'::jsonb) $$,
  'permission denied for schema private',
  'authenticated cannot execute private.register_api_request'
);

select throws_ok(
  $$ select private.create_point_transfer('11111111-1111-1111-1111-111111111111'::uuid, 'forged_transfer', '22222222-2222-2222-2222-222222222222'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, '44444444-4444-4444-4444-444444444444'::uuid, '55555555-5555-5555-5555-555555555555'::uuid, 5000) $$,
  'permission denied for schema private',
  'authenticated cannot execute private.create_point_transfer'
);

select throws_ok(
  $$ insert into private.point_transactions (api_request_id, actor_id, operation, request_id) values ('33333333-3333-3333-3333-333333333333'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'forged_insert', '66666666-6666-6666-6666-666666666666'::uuid) $$,
  'permission denied for schema private',
  'authenticated cannot insert private point transactions directly'
);

select * from finish();

rollback;
