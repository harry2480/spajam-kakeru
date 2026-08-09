create or replace function public.react_to_journal(
  p_journal_id uuid,
  p_reaction text,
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
  v_current_reaction public.journal_reaction_kind;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_journal record;
  v_normalized_reaction text := lower(pg_catalog.btrim(coalesce(p_reaction, '')));
  v_request_payload jsonb := jsonb_build_object('journalId', p_journal_id, 'reaction', v_normalized_reaction);
  v_response_body jsonb;
  v_stored_response_body jsonb;
begin
  if v_actor_id is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'journalId', p_journal_id);
  end if;

  if p_request_id is null or p_journal_id is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_request', 'journalId', p_journal_id);
  end if;

  if v_normalized_reaction not in ('cheer', 'doubt', 'free', 'trust') then
    return jsonb_build_object('ok', false, 'code', 'invalid_reaction', 'journalId', p_journal_id);
  end if;

  select api_request_id, is_replay, is_conflict, response_body
    into v_api_request_id, v_is_replay, v_is_conflict, v_stored_response_body
    from private.register_api_request(v_actor_id, 'react_to_journal', p_request_id, v_request_payload);

  if v_is_conflict then
    return jsonb_build_object('ok', false, 'code', 'idempotency_conflict', 'journalId', p_journal_id);
  end if;

  if v_is_replay then
    return v_stored_response_body;
  end if;

  select journals.id, declarations.status
    into v_journal
    from public.journals as journals
    join public.declarations as declarations
      on declarations.id = journals.declaration_id
   where journals.id = p_journal_id
     and declarations.status in ('open', 'evidence_submitted', 'settled')
   for update of journals;

  if not found then
    v_response_body := jsonb_build_object('ok', false, 'code', 'journal_not_found', 'journalId', p_journal_id);
    perform private.store_api_response(v_api_request_id, 'journal_not_found', v_response_body);
    return v_response_body;
  end if;

  perform 1
    from public.journal_reaction_stats
   where journal_id = p_journal_id
   for update;

  select reaction
    into v_current_reaction
    from public.journal_reactions
   where journal_id = p_journal_id
     and reactor_id = v_actor_id
   for update;

  if not found then
    insert into public.journal_reactions (journal_id, reactor_id, reaction)
    values (p_journal_id, v_actor_id, v_normalized_reaction::public.journal_reaction_kind);

    update public.journal_reaction_stats
       set cheer_count = cheer_count + case when v_normalized_reaction = 'cheer' then 1 else 0 end,
           doubt_count = doubt_count + case when v_normalized_reaction = 'doubt' then 1 else 0 end,
           free_count = free_count + case when v_normalized_reaction = 'free' then 1 else 0 end,
           trust_count = trust_count + case when v_normalized_reaction = 'trust' then 1 else 0 end,
           version = version + 1,
           updated_at = statement_timestamp()
     where journal_id = p_journal_id;

    v_response_body := private.journal_response(v_actor_id, 'reaction_set', p_journal_id);
    perform private.store_api_response(v_api_request_id, 'reaction_set', v_response_body);
    return v_response_body;
  end if;

  if v_current_reaction::text = v_normalized_reaction then
    delete from public.journal_reactions
     where journal_id = p_journal_id
       and reactor_id = v_actor_id;

    update public.journal_reaction_stats
       set cheer_count = cheer_count - case when v_normalized_reaction = 'cheer' then 1 else 0 end,
           doubt_count = doubt_count - case when v_normalized_reaction = 'doubt' then 1 else 0 end,
           free_count = free_count - case when v_normalized_reaction = 'free' then 1 else 0 end,
           trust_count = trust_count - case when v_normalized_reaction = 'trust' then 1 else 0 end,
           version = version + 1,
           updated_at = statement_timestamp()
     where journal_id = p_journal_id;

    v_response_body := private.journal_response(v_actor_id, 'reaction_removed', p_journal_id);
    perform private.store_api_response(v_api_request_id, 'reaction_removed', v_response_body);
    return v_response_body;
  end if;

  update public.journal_reactions
     set reaction = v_normalized_reaction::public.journal_reaction_kind,
         updated_at = statement_timestamp()
   where journal_id = p_journal_id
     and reactor_id = v_actor_id;

  update public.journal_reaction_stats
     set cheer_count = cheer_count
                         - case when v_current_reaction = 'cheer' then 1 else 0 end
                         + case when v_normalized_reaction = 'cheer' then 1 else 0 end,
         doubt_count = doubt_count
                         - case when v_current_reaction = 'doubt' then 1 else 0 end
                         + case when v_normalized_reaction = 'doubt' then 1 else 0 end,
         free_count = free_count
                        - case when v_current_reaction = 'free' then 1 else 0 end
                        + case when v_normalized_reaction = 'free' then 1 else 0 end,
         trust_count = trust_count
                         - case when v_current_reaction = 'trust' then 1 else 0 end
                         + case when v_normalized_reaction = 'trust' then 1 else 0 end,
         version = version + 1,
         updated_at = statement_timestamp()
   where journal_id = p_journal_id;

  v_response_body := private.journal_response(v_actor_id, 'reaction_replaced', p_journal_id);
  perform private.store_api_response(v_api_request_id, 'reaction_replaced', v_response_body);
  return v_response_body;
end;
$$;
