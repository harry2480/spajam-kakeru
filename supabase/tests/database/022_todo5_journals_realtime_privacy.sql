begin;

select plan(8);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('28888888-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('28888888-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);

set local role authenticated;
select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select public.bootstrap_points('95100000-0000-0000-0000-000000000001');

reset role;
set local role service_role;

create temp table secure_review as
select public.create_reviewed_declaration('28888888-0000-0000-0000-0000000000a1', '今週中にジムへ行く', 'this_sunday_2359_jst', '95100000-0000-0000-0000-000000000010') as response;

grant select on secure_review to authenticated;
grant select on secure_review to service_role;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '28888888-0000-0000-0000-0000000000a1', true);
select set_config('request.jwt.claims', '{"sub":"28888888-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}', true);
select public.publish_declaration(((select response ->> 'declarationId' from secure_review))::uuid, '95100000-0000-0000-0000-000000000020');

create temp table secure_journal as
select public.post_journal(
  ((select response ->> 'declarationId' from secure_review))::uuid,
  '証拠の進捗を共有する',
  '95100000-0000-0000-0000-000000000030'
) as response;

grant select on secure_journal to authenticated;
grant select on secure_journal to service_role;

select is(
  coalesce(
    has_column_privilege('authenticated', 'public.journals', 'owner_id', 'SELECT')::text,
    'false'
  ),
  'false',
  'authenticated clients cannot select journals.owner_id directly'
);

select is(
  coalesce(
    has_column_privilege('authenticated', 'public.journals', 'id', 'SELECT')::text,
    'false'
  ),
  'true',
  'authenticated clients can still select safe journal columns needed for realtime'
);

select is(
  (
    select pg_catalog.array_to_string(
      pg_catalog.array_agg(attributes.attname order by attributes.attnum),
      ','
    )
      from pg_catalog.pg_publication_rel as publication_rel
      join pg_catalog.pg_class as classes
        on classes.oid = publication_rel.prrelid
      join pg_catalog.pg_namespace as namespaces
        on namespaces.oid = classes.relnamespace
      join pg_catalog.pg_attribute as attributes
        on attributes.attrelid = classes.oid
       and attributes.attnum = any (publication_rel.prattrs)
     where namespaces.nspname = 'public'
       and classes.relname = 'journals'
       and publication_rel.prpubid = (
         select oid from pg_catalog.pg_publication where pubname = 'supabase_realtime'
       )
  ),
  'id,declaration_id,body,created_at,version',
  'supabase_realtime publishes only safe journal columns'
);

select is(
  (
    select pg_catalog.count(*)::integer
      from pg_catalog.pg_publication_rel as publication_rel
      join pg_catalog.pg_class as classes
        on classes.oid = publication_rel.prrelid
      join pg_catalog.pg_namespace as namespaces
        on namespaces.oid = classes.relnamespace
      join pg_catalog.pg_attribute as attributes
        on attributes.attrelid = classes.oid
       and attributes.attnum = any (publication_rel.prattrs)
     where namespaces.nspname = 'public'
       and classes.relname = 'journals'
       and attributes.attname = 'owner_id'
       and publication_rel.prpubid = (
         select oid from pg_catalog.pg_publication where pubname = 'supabase_realtime'
       )
  ),
  0,
  'supabase_realtime journals publication excludes owner_id'
);

set local role authenticated;

select throws_ok(
  $$ select owner_id from public.journals $$,
  'permission denied for table journals',
  'authenticated clients cannot query journals.owner_id'
);

select lives_ok(
  $$ select id, declaration_id, body, created_at, journal_date_jst, version from public.journals $$,
  'authenticated clients can query only safe journal columns'
);

reset role;

create or replace function pg_temp.try_privileged_journal_update(
  p_journal_id uuid
)
returns void
language plpgsql
security definer
as $$
begin
  update public.journals
     set body = 'tampered by privileged path'
   where id = p_journal_id;
end;
$$;

create or replace function pg_temp.try_privileged_journal_delete(
  p_journal_id uuid
)
returns void
language plpgsql
security definer
as $$
begin
  delete
    from public.journals
   where id = p_journal_id;
end;
$$;

grant execute on function pg_temp.try_privileged_journal_update(uuid) to service_role;
grant execute on function pg_temp.try_privileged_journal_delete(uuid) to service_role;

set local role service_role;

select throws_ok(
  $$
    select pg_temp.try_privileged_journal_update(
      ((select response ->> 'journalId' from secure_journal))::uuid
    )
  $$,
  'journals are immutable after create',
  'immutability trigger blocks privileged journal updates too'
);

select throws_ok(
  $$
    select pg_temp.try_privileged_journal_delete(
      ((select response ->> 'journalId' from secure_journal))::uuid
    )
  $$,
  'journals are immutable after create',
  'immutability trigger blocks privileged journal deletes too'
);

select * from finish();

rollback;
