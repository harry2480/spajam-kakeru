create or replace function private.enforce_evidence_storage_immutability()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.bucket_id = 'evidence' then
    raise exception 'evidence storage objects are immutable'
      using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger evidence_storage_objects_immutable_guard
before update or delete on storage.objects
for each row
execute function private.enforce_evidence_storage_immutability();
