create or replace function public.publish_declaration(
  p_declaration_id uuid,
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
  v_house_account_id uuid;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_request_payload jsonb := jsonb_build_object('declarationId', p_declaration_id);
  v_response_body jsonb;
  v_seed_amount integer := 100;
  v_seed_outcome text;
begin
  if v_actor_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'unauthenticated',
      'declarationId', p_declaration_id,
      'status', null,
      'doPoints', null,
      'noPoints', null
    );
  end if;

  if p_request_id is null or p_declaration_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_request',
      'declarationId', p_declaration_id,
      'status', null,
      'doPoints', null,
      'noPoints', null
    );
  end if;

  select api_request_id,
         is_replay,
         is_conflict,
         response_body
    into v_api_request_id,
         v_is_replay,
         v_is_conflict,
         v_response_body
    from private.register_api_request(
      v_actor_id,
      'publish_declaration',
      p_request_id,
      v_request_payload
    );

  if v_is_conflict then
    return jsonb_build_object(
      'ok', false,
      'code', 'idempotency_conflict',
      'declarationId', p_declaration_id,
      'status', null,
      'doPoints', null,
      'noPoints', null
    );
  end if;

  if v_is_replay then
    return v_response_body;
  end if;

  select *
    into v_declaration
    from public.declarations
   where id = p_declaration_id
   for update;

  if not found then
    v_response_body := jsonb_build_object(
      'ok', false,
      'code', 'declaration_not_found',
      'declarationId', p_declaration_id,
      'status', null,
      'doPoints', null,
      'noPoints', null
    );
    perform private.store_api_response(v_api_request_id, 'declaration_not_found', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.owner_id <> v_actor_id then
    v_response_body := jsonb_build_object(
      'ok', false,
      'code', 'forbidden_owner',
      'declarationId', p_declaration_id,
      'status', v_declaration.status,
      'doPoints', null,
      'noPoints', null
    );
    perform private.store_api_response(v_api_request_id, 'forbidden_owner', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.status <> 'approved' then
    v_response_body := jsonb_build_object(
      'ok', false,
      'code', 'invalid_state',
      'declarationId', p_declaration_id,
      'status', v_declaration.status,
      'doPoints', null,
      'noPoints', null
    );
    perform private.store_api_response(v_api_request_id, 'invalid_state', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.due_at <= statement_timestamp() then
    v_response_body := jsonb_build_object(
      'ok', false,
      'code', 'deadline_expired',
      'declarationId', p_declaration_id,
      'status', v_declaration.status,
      'doPoints', null,
      'noPoints', null
    );
    perform private.store_api_response(v_api_request_id, 'deadline_expired', v_response_body);
    return v_response_body;
  end if;

  select id
    into v_house_account_id
    from private.point_accounts
   where account_kind = 'house_treasury'
     and account_ref = 'house_treasury';

  select seed_outcome
    into v_seed_outcome
    from private.publish_declaration_seed_transaction(
    v_actor_id,
    p_request_id,
    v_api_request_id,
    v_house_account_id,
    v_declaration.do_account_id,
    v_declaration.no_account_id,
    v_seed_amount
  );

  if v_seed_outcome = 'treasury_exhausted' then
    v_response_body := jsonb_build_object(
      'ok', false,
      'code', 'treasury_exhausted',
      'declarationId', p_declaration_id,
      'status', v_declaration.status,
      'doPoints', null,
      'noPoints', null
    );
    perform private.store_api_response(v_api_request_id, 'treasury_exhausted', v_response_body);
    return v_response_body;
  end if;

  insert into public.declaration_stats (
    declaration_id,
    do_points,
    no_points,
    do_count,
    no_count,
    version
  )
  values (p_declaration_id, v_seed_amount, v_seed_amount, 0, 0, 1);

  update public.declarations
     set status = 'open',
         published_at = statement_timestamp()
   where id = p_declaration_id;

  v_response_body := jsonb_build_object(
    'ok', true,
    'code', 'published',
    'declarationId', p_declaration_id,
    'status', 'open',
    'doPoints', v_seed_amount,
    'noPoints', v_seed_amount,
    'seedAmount', v_seed_amount,
    'dueAt', v_declaration.due_at
  );

  perform private.store_api_response(v_api_request_id, 'published', v_response_body);

  return v_response_body;
end;
$$;
