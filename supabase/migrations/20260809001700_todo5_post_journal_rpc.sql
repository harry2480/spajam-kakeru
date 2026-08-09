create or replace function private.journal_response(
  p_actor_id uuid,
  p_code text,
  p_journal_id uuid
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'code', p_code,
    'journalId', journals.id,
    'declarationId', journals.declaration_id,
    'declarationStatus', declarations.status,
    'ownerHandle', profiles.handle,
    'body', journals.body,
    'createdAt', journals.created_at,
    'journalDate', journals.journal_date_jst,
    'version', journal_reaction_stats.version,
    'cheerCount', journal_reaction_stats.cheer_count,
    'doubtCount', journal_reaction_stats.doubt_count,
    'freeCount', journal_reaction_stats.free_count,
    'trustCount', journal_reaction_stats.trust_count,
    'callerReaction', journal_reactions.reaction::text
  )
    from public.journals as journals
    join public.declarations as declarations
      on declarations.id = journals.declaration_id
    join public.profiles as profiles
      on profiles.id = journals.owner_id
    join public.journal_reaction_stats as journal_reaction_stats
      on journal_reaction_stats.journal_id = journals.id
    left join public.journal_reactions as journal_reactions
      on journal_reactions.journal_id = journals.id
     and journal_reactions.reactor_id = p_actor_id
   where journals.id = p_journal_id;
$$;

create or replace function public.post_journal(
  p_declaration_id uuid,
  p_body text,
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
  v_body text := pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_body, '')), '\s+', ' ', 'g');
  v_declaration public.declarations%rowtype;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_journal_id uuid;
  v_request_payload jsonb := jsonb_build_object('body', v_body, 'declarationId', p_declaration_id);
  v_response_body jsonb;
  v_stored_response_body jsonb;
begin
  if v_actor_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'unauthenticated',
      'journalId', null,
      'declarationId', p_declaration_id,
      'declarationStatus', null
    );
  end if;

  if p_request_id is null or p_declaration_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_request',
      'journalId', null,
      'declarationId', p_declaration_id,
      'declarationStatus', null
    );
  end if;

  if pg_catalog.length(v_body) not between 1 and 500 then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_body',
      'journalId', null,
      'declarationId', p_declaration_id,
      'declarationStatus', null
    );
  end if;

  select api_request_id, is_replay, is_conflict, response_body
    into v_api_request_id, v_is_replay, v_is_conflict, v_stored_response_body
    from private.register_api_request(v_actor_id, 'post_journal', p_request_id, v_request_payload);

  if v_is_conflict then
    return jsonb_build_object(
      'ok', false,
      'code', 'idempotency_conflict',
      'journalId', null,
      'declarationId', p_declaration_id,
      'declarationStatus', null
    );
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
    v_response_body := jsonb_build_object('ok', false, 'code', 'declaration_not_found', 'journalId', null, 'declarationId', p_declaration_id, 'declarationStatus', null);
    perform private.store_api_response(v_api_request_id, 'declaration_not_found', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.owner_id <> v_actor_id then
    v_response_body := jsonb_build_object('ok', false, 'code', 'forbidden_owner', 'journalId', null, 'declarationId', p_declaration_id, 'declarationStatus', v_declaration.status);
    perform private.store_api_response(v_api_request_id, 'forbidden_owner', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.status not in ('open', 'evidence_submitted') then
    v_response_body := jsonb_build_object('ok', false, 'code', 'invalid_state', 'journalId', null, 'declarationId', p_declaration_id, 'declarationStatus', v_declaration.status);
    perform private.store_api_response(v_api_request_id, 'invalid_state', v_response_body);
    return v_response_body;
  end if;

  begin
    insert into public.journals (declaration_id, owner_id, body)
    values (p_declaration_id, v_actor_id, v_body)
    returning id into v_journal_id;
  exception
    when unique_violation then
      v_response_body := jsonb_build_object('ok', false, 'code', 'journal_already_exists_for_day', 'journalId', null, 'declarationId', p_declaration_id, 'declarationStatus', v_declaration.status);
      perform private.store_api_response(v_api_request_id, 'journal_already_exists_for_day', v_response_body);
      return v_response_body;
  end;

  v_response_body := private.journal_response(v_actor_id, 'journal_posted', v_journal_id);
  perform private.store_api_response(v_api_request_id, 'journal_posted', v_response_body);
  return v_response_body;
end;
$$;
