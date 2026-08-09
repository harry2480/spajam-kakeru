begin;

select plan(18);

select has_table(
  'public',
  'evidence_submissions',
  'evidence_submissions table exists for one private proof object per declaration'
);

select has_column(
  'public',
  'evidence_submissions',
  'declaration_id',
  'evidence_submissions links one proof to one declaration'
);

select has_column(
  'public',
  'evidence_submissions',
  'owner_id',
  'evidence_submissions stores the declaration owner for RLS checks'
);

select has_column(
  'public',
  'evidence_submissions',
  'storage_path',
  'evidence_submissions stores the immutable object path'
);

select has_column(
  'public',
  'evidence_submissions',
  'mime_type',
  'evidence_submissions stores the validated MIME type'
);

select has_column(
  'public',
  'evidence_submissions',
  'size_bytes',
  'evidence_submissions stores the validated object size'
);

select has_table(
  'public',
  'declaration_results',
  'declaration_results table exists for settled declaration outcomes'
);

select has_column(
  'public',
  'declaration_results',
  'outcome',
  'declaration_results stores achieved or failed outcome'
);

select has_column(
  'public',
  'declaration_results',
  'winning_side',
  'declaration_results stores the winning bet side'
);

select has_column(
  'public',
  'declaration_results',
  'top_no_bettor_id',
  'declaration_results keeps the top doubter for achieved outcomes'
);

select has_function(
  'public',
  'submit_evidence',
  array['uuid', 'text', 'uuid'],
  'submit_evidence RPC exists for owner-only proof submission'
);

select has_function(
  'public',
  'settle_declaration',
  array['uuid', 'text', 'text', 'uuid'],
  'settle_declaration RPC exists for service-role-only atomic settlement'
);

select is(
  coalesce(
    (select public::text from storage.buckets where id = 'evidence'),
    'null'
  ),
  'false',
  'evidence bucket exists and stays private'
);

select is(
  coalesce(
    (select file_size_limit::text from storage.buckets where id = 'evidence'),
    'null'
  ),
  '10485760',
  'evidence bucket enforces the 10MiB object limit'
);

select is(
  coalesce(
    (select array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'evidence'),
    'null'
  ),
  'image/jpeg,image/png,image/webp',
  'evidence bucket restricts uploads to jpeg/png/webp only'
);

select is(
  coalesce(
    has_function_privilege(
      'authenticated',
      to_regprocedure('public.submit_evidence(uuid, text, uuid)'),
      'EXECUTE'
    )::text,
    'false'
  ),
  'true',
  'authenticated clients can execute submit_evidence'
);

select is(
  coalesce(
    has_function_privilege(
      'authenticated',
      to_regprocedure('public.settle_declaration(uuid, text, text, uuid)'),
      'EXECUTE'
    )::text,
    'false'
  ),
  'false',
  'authenticated clients cannot execute settle_declaration directly'
);

select is(
  to_regprocedure('public.appeal_declaration(uuid, uuid)') is null,
  true,
  'no appeal API exists in the Todo 6 slice'
);

select * from finish();

rollback;
