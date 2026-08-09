create or replace function private.classify_declaration_review(
  p_body text
)
returns table (
  response_code text,
  review_reason_code text,
  review_status public.declaration_state,
  review_summary text
)
language plpgsql
set search_path = ''
as $$
declare
  v_body text := pg_catalog.regexp_replace(pg_catalog.btrim(p_body), '\s+', ' ', 'g');
begin
  if v_body ~ '(やる気|気合|頑張る|本気)' then
    return query
    select
      'unverifiable',
      'unverifiable',
      'rejected'::public.declaration_state,
      '達成の基準が外から確認できません。';
    return;
  end if;

  return query
  select
    'approved',
    'verifiable',
    'approved'::public.declaration_state,
    'Externally verifiable declaration approved.';
end;
$$;

create or replace function private.create_declaration_escrow_accounts(
  p_declaration_id uuid
)
returns table (
  do_account_id uuid,
  no_account_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', pg_catalog.format('declaration:%s:do', p_declaration_id), 0)
  returning id into do_account_id;

  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', pg_catalog.format('declaration:%s:no', p_declaration_id), 0)
  returning id into no_account_id;

  return next;
end;
$$;

create or replace function public.create_reviewed_declaration(
  p_actor_id uuid,
  p_body text,
  p_deadline_kind text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_api_request_id uuid;
  v_body text := pg_catalog.regexp_replace(pg_catalog.btrim(p_body), '\s+', ' ', 'g');
  v_declaration_id uuid := extensions.gen_random_uuid();
  v_do_account_id uuid;
  v_due_at timestamptz;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_no_account_id uuid;
  v_request_payload jsonb := jsonb_build_object(
    'body', pg_catalog.regexp_replace(pg_catalog.btrim(p_body), '\s+', ' ', 'g'),
    'deadlineKind', p_deadline_kind
  );
  v_response_body jsonb;
  v_response_code text;
  v_review_reason_code text;
  v_review_status public.declaration_state;
  v_review_summary text;
  v_stored_response_body jsonb;
begin
  if p_actor_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'unauthenticated',
      'declarationId', null,
      'actorId', null,
      'body', null,
      'deadlineKind', p_deadline_kind,
      'dueAt', null,
      'status', null,
      'review', null
    );
  end if;

  if p_request_id is null or v_body = '' then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_request',
      'declarationId', null,
      'actorId', p_actor_id,
      'body', v_body,
      'deadlineKind', p_deadline_kind,
      'dueAt', null,
      'status', null,
      'review', null
    );
  end if;

  v_due_at := private.resolve_declaration_due_at(p_deadline_kind, statement_timestamp());

  if v_due_at is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_deadline_kind',
      'declarationId', null,
      'actorId', p_actor_id,
      'body', v_body,
      'deadlineKind', p_deadline_kind,
      'dueAt', null,
      'status', null,
      'review', null
    );
  end if;

  select api_request_id,
         is_replay,
         is_conflict,
         response_body
    into v_api_request_id,
         v_is_replay,
         v_is_conflict,
         v_stored_response_body
    from private.register_api_request(
      p_actor_id,
      'create_reviewed_declaration',
      p_request_id,
      v_request_payload
    );

  if v_is_conflict then
    return jsonb_build_object(
      'ok', false,
      'code', 'idempotency_conflict',
      'declarationId', null,
      'actorId', p_actor_id,
      'body', v_body,
      'deadlineKind', p_deadline_kind,
      'dueAt', null,
      'status', null,
      'review', null
    );
  end if;

  if v_is_replay then
    return v_stored_response_body;
  end if;

  select response_code,
         review_reason_code,
         review_status,
         review_summary
    into v_response_code,
         v_review_reason_code,
         v_review_status,
         v_review_summary
    from private.classify_declaration_review(v_body);

  begin
    select do_account_id, no_account_id
      into v_do_account_id, v_no_account_id
      from private.create_declaration_escrow_accounts(v_declaration_id);

    insert into public.declarations (
      id,
      owner_id,
      body,
      deadline_kind,
      due_at,
      status,
      do_account_id,
      no_account_id
    ) values (
      v_declaration_id,
      p_actor_id,
      v_body,
      p_deadline_kind::public.declaration_deadline_kind,
      v_due_at,
      'draft_review',
      v_do_account_id,
      v_no_account_id
    );

    update public.declarations
       set status = v_review_status,
           review_reason_code = v_review_reason_code,
           review_summary = v_review_summary,
           reviewed_at = statement_timestamp()
     where id = v_declaration_id;
  exception
    when unique_violation then
      v_response_body := jsonb_build_object(
        'ok', false,
        'code', 'duplicate_active_declaration',
        'declarationId', null,
        'actorId', p_actor_id,
        'body', v_body,
        'deadlineKind', p_deadline_kind,
        'dueAt', v_due_at,
        'status', null,
        'review', null
      );
      perform private.store_api_response(v_api_request_id, 'duplicate_active_declaration', v_response_body);
      return v_response_body;
  end;

  v_response_body := jsonb_build_object(
    'ok', true,
    'code', v_response_code,
    'declarationId', v_declaration_id,
    'actorId', p_actor_id,
    'body', v_body,
    'deadlineKind', p_deadline_kind,
    'dueAt', v_due_at,
    'status', v_review_status,
    'review', jsonb_build_object(
      'decision', case when v_review_status = 'approved' then 'approved' else 'rejected' end,
      'reasonCode', v_review_reason_code,
      'summary', v_review_summary
    )
  );

  perform private.store_api_response(v_api_request_id, v_response_code, v_response_body);

  return v_response_body;
end;
$$;
