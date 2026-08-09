create or replace function public.place_bet(
  p_declaration_id uuid,
  p_side text,
  p_amount numeric,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_amount integer;
  v_api_request_id uuid;
  v_bet_transaction_id uuid;
  v_declaration public.declarations%rowtype;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_other_account_id uuid;
  v_request_payload jsonb := jsonb_build_object(
    'amount', p_amount,
    'declarationId', p_declaration_id,
    'side', p_side
  );
  v_response_body jsonb;
  v_selected_account_id uuid;
  v_side text := lower(pg_catalog.btrim(coalesce(p_side, '')));
  v_stats public.declaration_stats%rowtype;
  v_stored_response_body jsonb;
  v_user_account_id uuid;
  v_user_balance integer;
begin
  if v_actor_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'unauthenticated',
      'declarationId', p_declaration_id,
      'side', null,
      'amount', null,
      'balance', null,
      'doPoints', null,
      'noPoints', null,
      'doCount', null,
      'noCount', null,
      'version', null,
      'transactionId', null,
      'bettorId', null
    );
  end if;

  if p_request_id is null or p_declaration_id is null or p_amount is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_request',
      'declarationId', p_declaration_id,
      'side', null,
      'amount', null,
      'balance', null,
      'doPoints', null,
      'noPoints', null,
      'doCount', null,
      'noCount', null,
      'version', null,
      'transactionId', null,
      'bettorId', v_actor_id
    );
  end if;

  if v_side not in ('do', 'no') then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_side',
      'declarationId', p_declaration_id,
      'side', null,
      'amount', null,
      'balance', null,
      'doPoints', null,
      'noPoints', null,
      'doCount', null,
      'noCount', null,
      'version', null,
      'transactionId', null,
      'bettorId', v_actor_id
    );
  end if;

  if p_amount <= 0 or p_amount <> trunc(p_amount) or p_amount > 2147483647 then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_amount',
      'declarationId', p_declaration_id,
      'side', v_side,
      'amount', null,
      'balance', null,
      'doPoints', null,
      'noPoints', null,
      'doCount', null,
      'noCount', null,
      'version', null,
      'transactionId', null,
      'bettorId', v_actor_id
    );
  end if;

  v_amount := p_amount::integer;
  v_user_account_id := private.ensure_profile_and_user_account(v_actor_id);

  select api_request_id,
         is_replay,
         is_conflict,
         response_body
    into v_api_request_id,
         v_is_replay,
         v_is_conflict,
         v_stored_response_body
    from private.register_api_request(v_actor_id, 'place_bet', p_request_id, v_request_payload);

  if v_is_conflict then
    return jsonb_build_object(
      'ok', false,
      'code', 'idempotency_conflict',
      'declarationId', p_declaration_id,
      'side', v_side,
      'amount', v_amount,
      'balance', null,
      'doPoints', null,
      'noPoints', null,
      'doCount', null,
      'noCount', null,
      'version', null,
      'transactionId', null,
      'bettorId', v_actor_id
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
    v_response_body := jsonb_build_object('ok', false, 'code', 'declaration_not_found', 'declarationId', p_declaration_id, 'side', v_side, 'amount', v_amount, 'balance', null, 'doPoints', null, 'noPoints', null, 'doCount', null, 'noCount', null, 'version', null, 'transactionId', null, 'bettorId', v_actor_id);
    perform private.store_api_response(v_api_request_id, 'declaration_not_found', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.owner_id = v_actor_id then
    v_response_body := jsonb_build_object('ok', false, 'code', 'forbidden_owner', 'declarationId', p_declaration_id, 'side', v_side, 'amount', v_amount, 'balance', null, 'doPoints', null, 'noPoints', null, 'doCount', null, 'noCount', null, 'version', null, 'transactionId', null, 'bettorId', v_actor_id);
    perform private.store_api_response(v_api_request_id, 'forbidden_owner', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.status <> 'open' then
    v_response_body := jsonb_build_object('ok', false, 'code', 'invalid_state', 'declarationId', p_declaration_id, 'side', v_side, 'amount', v_amount, 'balance', null, 'doPoints', null, 'noPoints', null, 'doCount', null, 'noCount', null, 'version', null, 'transactionId', null, 'bettorId', v_actor_id);
    perform private.store_api_response(v_api_request_id, 'invalid_state', v_response_body);
    return v_response_body;
  end if;

  if v_declaration.due_at <= statement_timestamp() then
    v_response_body := jsonb_build_object('ok', false, 'code', 'deadline_expired', 'declarationId', p_declaration_id, 'side', v_side, 'amount', v_amount, 'balance', null, 'doPoints', null, 'noPoints', null, 'doCount', null, 'noCount', null, 'version', null, 'transactionId', null, 'bettorId', v_actor_id);
    perform private.store_api_response(v_api_request_id, 'deadline_expired', v_response_body);
    return v_response_body;
  end if;

  if exists (
    select 1
      from public.bets
     where declaration_id = p_declaration_id
       and bettor_id = v_actor_id
  ) then
    v_response_body := jsonb_build_object('ok', false, 'code', 'already_bet', 'declarationId', p_declaration_id, 'side', v_side, 'amount', v_amount, 'balance', null, 'doPoints', null, 'noPoints', null, 'doCount', null, 'noCount', null, 'version', null, 'transactionId', null, 'bettorId', v_actor_id);
    perform private.store_api_response(v_api_request_id, 'already_bet', v_response_body);
    return v_response_body;
  end if;

  if v_side = 'do' then
    v_selected_account_id := v_declaration.do_account_id;
    v_other_account_id := v_declaration.no_account_id;
  else
    v_selected_account_id := v_declaration.no_account_id;
    v_other_account_id := v_declaration.do_account_id;
  end if;

  begin
    v_bet_transaction_id := private.place_bet_transfer(
      v_actor_id,
      p_request_id,
      v_api_request_id,
      v_user_account_id,
      v_selected_account_id,
      v_other_account_id,
      v_amount
    );
  exception
    when sqlstate '23514' then
      v_response_body := jsonb_build_object('ok', false, 'code', 'insufficient_balance', 'declarationId', p_declaration_id, 'side', v_side, 'amount', v_amount, 'balance', null, 'doPoints', null, 'noPoints', null, 'doCount', null, 'noCount', null, 'version', null, 'transactionId', null, 'bettorId', v_actor_id);
      perform private.store_api_response(v_api_request_id, 'insufficient_balance', v_response_body);
      return v_response_body;
  end;

  insert into public.bets (declaration_id, bettor_id, side, amount, transaction_id)
  values (p_declaration_id, v_actor_id, v_side::public.bet_side, v_amount, v_bet_transaction_id);

  update public.declaration_stats
     set do_points = do_points + case when v_side = 'do' then v_amount else 0 end,
         no_points = no_points + case when v_side = 'no' then v_amount else 0 end,
         do_count = do_count + case when v_side = 'do' then 1 else 0 end,
         no_count = no_count + case when v_side = 'no' then 1 else 0 end,
         version = version + 1,
         updated_at = statement_timestamp()
   where declaration_id = p_declaration_id
   returning * into v_stats;

  select balance
    into v_user_balance
    from private.point_accounts
   where id = v_user_account_id;

  v_response_body := jsonb_build_object(
    'ok', true,
    'code', 'bet_placed',
    'declarationId', p_declaration_id,
    'side', v_side,
    'amount', v_amount,
    'balance', v_user_balance,
    'doPoints', v_stats.do_points,
    'noPoints', v_stats.no_points,
    'doCount', v_stats.do_count,
    'noCount', v_stats.no_count,
    'version', v_stats.version,
    'transactionId', v_bet_transaction_id,
    'bettorId', v_actor_id
  );

  perform private.store_api_response(v_api_request_id, 'bet_placed', v_response_body);

  return v_response_body;
exception
  when unique_violation then
    v_response_body := jsonb_build_object('ok', false, 'code', 'already_bet', 'declarationId', p_declaration_id, 'side', v_side, 'amount', v_amount, 'balance', null, 'doPoints', null, 'noPoints', null, 'doCount', null, 'noCount', null, 'version', null, 'transactionId', null, 'bettorId', v_actor_id);
    if v_api_request_id is not null then
      perform private.store_api_response(v_api_request_id, 'already_bet', v_response_body);
    end if;
    return v_response_body;
end;
$$;
