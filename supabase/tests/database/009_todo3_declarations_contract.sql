begin;

select plan(15);

select has_table(
  'public',
  'declarations',
  'declarations table exists for reviewed declaration lifecycle'
);

select has_column(
  'public',
  'declarations',
  'deadline_kind',
  'declarations stores the requested deadline kind'
);

select col_type_is(
  'public',
  'declarations',
  'deadline_kind',
  'public.declaration_deadline_kind',
  'declarations.deadline_kind uses the declaration deadline enum'
);

select col_type_is(
  'public',
  'declarations',
  'status',
  'public.declaration_state',
  'declarations.status uses the declaration state enum'
);

select col_type_is(
  'public',
  'declarations',
  'due_at',
  'timestamp with time zone',
  'declarations.due_at is stored as timestamptz'
);

select has_column(
  'public',
  'declarations',
  'do_account_id',
  'declarations tracks the do escrow account linkage'
);

select has_column(
  'public',
  'declarations',
  'no_account_id',
  'declarations tracks the no escrow account linkage'
);

select has_table(
  'public',
  'declaration_stats',
  'declaration_stats table exists for safe aggregate odds data'
);

select col_type_is(
  'public',
  'declaration_stats',
  'do_points',
  'integer',
  'declaration_stats.do_points uses integer point totals'
);

select has_view(
  'public',
  'declaration_cards',
  'safe declaration_cards projection exists for floor reads'
);

select has_function(
  'private',
  'resolve_declaration_due_at',
  array['text', 'timestamp with time zone'],
  'private.resolve_declaration_due_at exists for deterministic JST deadlines'
);

select has_function(
  'public',
  'create_reviewed_declaration',
  array['uuid', 'text', 'text', 'uuid'],
  'service review RPC exists for declaration create/review'
);

select has_function(
  'public',
  'publish_declaration',
  array['uuid', 'uuid'],
  'publish_declaration RPC exists for owner-controlled opening'
);

select has_function(
  'private',
  'publish_declaration_seed_transaction',
  array['uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'integer'],
  'private seed transaction helper exists for one-transaction publish seeding'
);

select is(
  (
    select pg_catalog.count(*)::integer
      from pg_catalog.pg_indexes
     where schemaname = 'public'
       and tablename = 'declarations'
       and indexdef ilike '%owner_id%'
       and indexdef ilike '%draft_review%'
       and indexdef ilike '%approved%'
       and indexdef ilike '%open%'
       and indexdef ilike '%evidence_submitted%'
  ),
  1,
  'declarations exposes one active-declaration partial unique index'
);

select * from finish();

rollback;
