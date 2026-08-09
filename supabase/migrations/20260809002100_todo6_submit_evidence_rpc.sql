create or replace function public.submit_evidence(
  p_declaration_id uuid,
  p_object_path text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_api_request_id uuid;
  v_declaration public.declarations%rowtype;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_object storage.objects%rowtype;
  v_parts text[] := string_to_array(coalesce(p_object_path, ''), '/');
  v_request_payload jsonb := jsonb_build_object('declarationId', p_declaration_id, 'objectPath', p_object_path);
  v_response_body jsonb;
  v_size_bytes integer;
  v_stored_response_body jsonb;
  v_trimmed_path text := coalesce(nullif(pg_catalog.btrim(p_object_path), ''), '');
begin
  if v_actor_id is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'declarationId', p_declaration_id, 'status', null, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
  end if;

  if p_request_id is null or p_declaration_id is null or v_trimmed_path = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid_request', 'declarationId', p_declaration_id, 'status', null, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
  end if;

  select api_request_id,
         is_replay,
         is_conflict,
         response_body
    into v_api_request_id,
         v_is_replay,
         v_is_conflict,
         v_stored_response_body
    from private.register_api_request(v_actor_id, 'submit_evidence', p_request_id, v_request_payload);

  if v_is_conflict then
    return jsonb_build_object('ok', false, 'code', 'idempotency_conflict', 'declarationId', p_declaration_id, 'status', null, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
  end if;

  if v_is_replay then
    return v_stored_response_body;
  end if;

  select *
    into v_declaration
    from public.declarations
   where id = p_declaration_id
   for update;

  if not found then
    v_response_body := jsonb_build_object('ok', false, 'code', 'declaration_not_found', 'declarationId', p_declaration_id, 'status', null, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'declaration_not_found', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.owner_id <> v_actor_id then
    v_response_body := jsonb_build_object('ok', false, 'code', 'forbidden_owner', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'forbidden_owner', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.status <> 'open' then
    v_response_body := jsonb_build_object('ok', false, 'code', 'invalid_state', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'invalid_state', v_response_body);
    return v_response_body;
  end if;

  if statement_timestamp() > v_declaration.due_at + interval '24 hours' then
    v_response_body := jsonb_build_object('ok', false, 'code', 'evidence_window_closed', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'evidence_window_closed', v_response_body);
    return v_response_body;
  end if;

  if pg_catalog.array_length(v_parts, 1) <> 3
     or v_parts[1] <> v_actor_id::text
     or v_parts[2] <> p_declaration_id::text
     or v_parts[3] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_response_body := jsonb_build_object('ok', false, 'code', 'invalid_object_path', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'invalid_object_path', v_response_body);
    return v_response_body;
  end if;

  select *
    into v_object
    from storage.objects
   where bucket_id = 'evidence'
     and name = v_trimmed_path;

  if not found then
    v_response_body := jsonb_build_object('ok', false, 'code', 'object_not_found', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'object_not_found', v_response_body);
    return v_response_body;
  end if;

  if v_object.owner <> v_actor_id or v_object.owner_id <> v_actor_id::text then
    v_response_body := jsonb_build_object('ok', false, 'code', 'object_not_owned', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'object_not_owned', v_response_body);
    return v_response_body;
  end if;

  if coalesce(v_object.metadata ->> 'mimetype', '') not in ('image/jpeg', 'image/png', 'image/webp') then
    v_response_body := jsonb_build_object('ok', false, 'code', 'invalid_object_mime_type', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'invalid_object_mime_type', v_response_body);
    return v_response_body;
  end if;

  v_size_bytes := coalesce((v_object.metadata ->> 'size')::integer, (v_object.metadata ->> 'contentLength')::integer);

  if v_size_bytes is null or v_size_bytes <= 0 or v_size_bytes > 10485760 then
    v_response_body := jsonb_build_object('ok', false, 'code', 'invalid_object_size', 'declarationId', p_declaration_id, 'status', v_declaration.status, 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    perform private.store_api_response(v_api_request_id, 'invalid_object_size', v_response_body);
    return v_response_body;
  end if;

  insert into public.evidence_submissions (declaration_id, owner_id, storage_path, mime_type, size_bytes)
  values (p_declaration_id, v_actor_id, v_trimmed_path, v_object.metadata ->> 'mimetype', v_size_bytes);

  update public.declarations
     set status = 'evidence_submitted'
   where id = p_declaration_id;

  v_response_body := jsonb_build_object(
    'ok', true,
    'code', 'evidence_submitted',
    'declarationId', p_declaration_id,
    'status', 'evidence_submitted',
    'objectPath', v_trimmed_path,
    'mimeType', v_object.metadata ->> 'mimetype',
    'sizeBytes', v_size_bytes,
    'submittedAt', statement_timestamp()
  );

  perform private.store_api_response(v_api_request_id, 'evidence_submitted', v_response_body);

  return v_response_body;
exception
  when unique_violation then
    v_response_body := jsonb_build_object('ok', false, 'code', 'invalid_state', 'declarationId', p_declaration_id, 'status', 'evidence_submitted', 'objectPath', null, 'mimeType', null, 'sizeBytes', null, 'submittedAt', null);
    if v_api_request_id is not null then
      perform private.store_api_response(v_api_request_id, 'invalid_state', v_response_body);
    end if;
    return v_response_body;
end;
$$;
