alter table public.evidence_submissions enable row level security;
alter table public.declaration_results enable row level security;

create policy evidence_submissions_owner_read
on public.evidence_submissions
for select
to authenticated
using (owner_id = auth.uid());

create policy storage_objects_evidence_owner_select
on storage.objects
for select
to authenticated
using (bucket_id = 'evidence' and owner_id = auth.uid()::text);

create policy storage_objects_evidence_owner_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'evidence'
  and owner_id = auth.uid()::text
  and (storage.foldername(name))[1] = auth.uid()::text
  and pg_catalog.array_length(storage.foldername(name), 1) = 2
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and storage.filename(name) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and not exists (
    select 1
      from storage.objects as existing_objects
     where existing_objects.bucket_id = 'evidence'
       and existing_objects.owner_id = auth.uid()::text
       and (storage.foldername(existing_objects.name))[2] = (storage.foldername(name))[2]
  )
);

revoke all on table public.evidence_submissions from public;
revoke all on table public.evidence_submissions from anon;
revoke all on table public.evidence_submissions from authenticated;
grant select on table public.evidence_submissions to authenticated;
grant select on table public.evidence_submissions to service_role;

revoke all on table public.declaration_results from public;
revoke all on table public.declaration_results from anon;
revoke all on table public.declaration_results from authenticated;
grant select on table public.declarations to service_role;
grant update on table public.declarations to service_role;
grant select on table public.declaration_results to service_role;

revoke execute on function public.submit_evidence(uuid, text, uuid) from public;
revoke execute on function public.submit_evidence(uuid, text, uuid) from anon;
grant execute on function public.submit_evidence(uuid, text, uuid) to authenticated;

revoke execute on function public.settle_declaration(uuid, text, text, uuid) from public;
revoke execute on function public.settle_declaration(uuid, text, text, uuid) from anon;
revoke execute on function public.settle_declaration(uuid, text, text, uuid) from authenticated;
grant execute on function public.settle_declaration(uuid, text, text, uuid) to service_role;
