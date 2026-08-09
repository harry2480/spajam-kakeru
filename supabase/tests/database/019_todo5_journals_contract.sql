begin;

select plan(15);

select has_table(
  'public',
  'journals',
  'journals table exists for immutable declaration owner updates'
);

select has_table(
  'public',
  'journal_reactions',
  'journal_reactions table exists for one reaction per caller'
);

select has_table(
  'public',
  'journal_reaction_stats',
  'journal_reaction_stats table exists for safe aggregate counts'
);

select has_column(
  'public',
  'journals',
  'journal_date_jst',
  'journals stores the DB-derived JST day'
);

select col_type_is(
  'public',
  'journals',
  'journal_date_jst',
  'date',
  'journals.journal_date_jst uses the date type'
);

select has_column(
  'public',
  'journals',
  'version',
  'journals stores a stable version for realtime dedupe'
);

select has_view(
  'public',
  'declaration_journals',
  'safe declaration_journals projection exists for reader-facing journal data'
);

select has_function(
  'public',
  'post_journal',
  array['uuid', 'text', 'uuid'],
  'post_journal RPC exists for owner-only immutable journal creation'
);

select has_function(
  'public',
  'react_to_journal',
  array['uuid', 'text', 'uuid'],
  'react_to_journal RPC exists for toggle/replace reactions'
);

select is(
  (
    select pg_catalog.count(*)::integer
      from pg_catalog.pg_indexes
     where schemaname = 'public'
       and tablename = 'journals'
       and indexdef ilike '%declaration_id%'
       and indexdef ilike '%journal_date_jst%'
       and indexdef ilike '%unique%'
  ),
  1,
  'journals exposes one unique declaration-per-JST-day index'
);

select is(
  (
    select relrowsecurity::text
      from pg_catalog.pg_class as classes
      join pg_catalog.pg_namespace as namespaces
        on namespaces.oid = classes.relnamespace
     where namespaces.nspname = 'public'
       and classes.relname = 'journals'
  ),
  'true',
  'journals keeps row level security enabled'
);

select is(
  (
    select relrowsecurity::text
      from pg_catalog.pg_class as classes
      join pg_catalog.pg_namespace as namespaces
        on namespaces.oid = classes.relnamespace
     where namespaces.nspname = 'public'
       and classes.relname = 'journal_reactions'
  ),
  'true',
  'journal_reactions keeps row level security enabled'
);

select is(
  (
    select pg_catalog.count(*)::integer
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename in ('journals', 'journal_reaction_stats')
  ),
  2,
  'supabase_realtime publishes journals and safe reaction aggregates only'
);

select is(
  (
    select pg_catalog.count(*)::integer
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'journal_reactions'
  ),
  0,
  'supabase_realtime does not publish raw journal_reactions rows'
);

select is(
  coalesce(
    has_function_privilege(
      'authenticated',
      to_regprocedure('public.post_journal(uuid, text, uuid)'),
      'EXECUTE'
    )::text,
    'false'
  ),
  'true',
  'authenticated clients can execute public.post_journal'
);

select * from finish();

rollback;
