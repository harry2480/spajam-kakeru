begin;

select plan(12);

select has_table(
  'public',
  'profiles',
  'profiles table exists for auth-linked user records'
);

select has_schema(
  'private',
  'private schema exists for non-exposed accounting tables'
);

select has_table(
  'private',
  'point_accounts',
  'point_accounts table exists in private schema'
);

select has_table(
  'private',
  'point_transactions',
  'point_transactions table exists in private schema'
);

select has_table(
  'private',
  'point_entries',
  'point_entries table exists in private schema'
);

select has_table(
  'private',
  'api_requests',
  'api_requests table exists in private schema'
);

select col_type_is(
  'private',
  'point_accounts',
  'balance',
  'integer',
  'point_accounts.balance uses integer points'
);

select col_not_null(
  'private',
  'point_accounts',
  'balance',
  'point_accounts.balance is required'
);

select col_type_is(
  'private',
  'point_entries',
  'amount',
  'integer',
  'point_entries.amount uses integer points'
);

select has_function(
  'public',
  'bootstrap_points',
  array['uuid'],
  'bootstrap_points RPC exists for authenticated bootstrap'
);

select function_returns(
  'public',
  'bootstrap_points',
  array['uuid'],
  'jsonb',
  'bootstrap_points returns a typed jsonb response payload'
);

select function_lang_is(
  'public',
  'bootstrap_points',
  array['uuid'],
  'plpgsql',
  'bootstrap_points uses plpgsql for transactional bootstrap logic'
);

select * from finish();

rollback;
