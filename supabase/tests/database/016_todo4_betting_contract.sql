begin;

select plan(13);

select has_table(
  'public',
  'bets',
  'bets table exists for private per-bettor stake records'
);

select has_column(
  'public',
  'bets',
  'bettor_id',
  'bets stores the authenticated bettor id'
);

select has_column(
  'public',
  'bets',
  'declaration_id',
  'bets links each stake to one declaration'
);

select has_column(
  'public',
  'bets',
  'side',
  'bets stores the selected do/no side'
);

select has_column(
  'public',
  'bets',
  'amount',
  'bets stores the positive integer stake amount'
);

select col_type_is(
  'public',
  'bets',
  'amount',
  'integer',
  'bets.amount uses integer points'
);

select has_view(
  'public',
  'my_bets',
  'my_bets safe projection exists for caller-only raw bet reads'
);

select has_function(
  'public',
  'place_bet',
  array['uuid', 'text', 'numeric', 'uuid'],
  'place_bet RPC exists for atomic betting mutations'
);

select is(
  (
    select pg_catalog.count(*)::integer
      from pg_catalog.pg_indexes
     where schemaname = 'public'
       and tablename = 'bets'
       and indexdef ilike '%declaration_id%'
       and indexdef ilike '%bettor_id%'
       and indexdef ilike '%unique%'
  ),
  1,
  'bets exposes one unique bettor-per-declaration index'
);

select is(
  (
    select relrowsecurity::text
      from pg_catalog.pg_class as classes
      join pg_catalog.pg_namespace as namespaces
        on namespaces.oid = classes.relnamespace
     where namespaces.nspname = 'public'
       and classes.relname = 'bets'
  ),
  'true',
  'bets keeps row level security enabled as defense in depth'
);

select is(
  coalesce(
    has_function_privilege(
      'authenticated',
      to_regprocedure('public.place_bet(uuid, text, numeric, uuid)'),
      'EXECUTE'
    )::text,
    'false'
  ),
  'true',
  'authenticated clients can execute public.place_bet'
);

select is(
  coalesce(
    has_table_privilege('authenticated', to_regclass('public.bets'), 'SELECT')::text,
    'false'
  ),
  'false',
  'authenticated clients cannot read raw public.bets directly without RLS-mediated projection'
);

select is(
  coalesce(
    has_function_privilege(
      'authenticated',
      to_regprocedure('private.place_bet_transfer(uuid, uuid, uuid, uuid, uuid, uuid, integer)'),
      'EXECUTE'
    )::text,
    'false'
  ),
  'false',
  'authenticated clients cannot execute the private betting ledger helper'
);

select * from finish();

rollback;
