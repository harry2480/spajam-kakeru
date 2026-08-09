create or replace function private.create_point_transfer(
  p_actor_id uuid,
  p_operation text,
  p_request_id uuid,
  p_api_request_id uuid,
  p_debit_account_id uuid,
  p_credit_account_id uuid,
  p_amount integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debit_balance integer;
  v_locked_account_count integer;
  v_transaction_id uuid;
begin
  if p_amount <= 0 then
    raise exception 'point transfer amount must be positive'
      using errcode = '22023';
  end if;

  if p_debit_account_id = p_credit_account_id then
    raise exception 'point transfer accounts must be distinct'
      using errcode = '22023';
  end if;

  with locked_accounts as (
    select id
      from private.point_accounts
     where id in (p_debit_account_id, p_credit_account_id)
     order by id
     for update
  )
  select pg_catalog.count(*)
    into v_locked_account_count
    from locked_accounts;

  if v_locked_account_count <> 2 then
    raise exception 'point transfer requires two existing accounts'
      using errcode = 'P0001';
  end if;

  select balance
    into v_debit_balance
    from private.point_accounts
   where id = p_debit_account_id;

  if v_debit_balance < p_amount then
    raise exception 'insufficient balance for transfer'
      using errcode = '23514';
  end if;

  insert into private.point_transactions (api_request_id, actor_id, operation, request_id)
  values (p_api_request_id, p_actor_id, p_operation, p_request_id)
  returning id into v_transaction_id;

  insert into private.point_entries (transaction_id, account_id, amount)
  values
    (v_transaction_id, p_debit_account_id, -p_amount),
    (v_transaction_id, p_credit_account_id, p_amount);

  perform pg_catalog.set_config('private.allow_balance_update', 'on', true);

  update private.point_accounts
     set balance = balance - p_amount,
         updated_at = statement_timestamp()
   where id = p_debit_account_id;

  update private.point_accounts
     set balance = balance + p_amount,
         updated_at = statement_timestamp()
   where id = p_credit_account_id;

  perform pg_catalog.set_config('private.allow_balance_update', 'off', true);

  return v_transaction_id;
end;
$$;

create or replace function public.bootstrap_points(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_actor_is_anonymous boolean := coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
  v_api_request_id uuid;
  v_house_account_id uuid;
  v_house_balance integer;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_profile_id uuid;
  v_request_payload jsonb := jsonb_build_object(
    'grant_amount', 1200,
    'operation', 'bootstrap_points'
  );
  v_response_body jsonb;
  v_response_code text;
  v_stored_response_body jsonb;
  v_stored_response_code text;
  v_transaction_id uuid;
  v_user_account_id uuid;
  v_user_balance integer;
begin
  if v_actor_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'unauthenticated',
      'requestId', p_request_id,
      'actorId', null,
      'profileId', null,
      'accountId', null,
      'transactionId', null,
      'balance', null,
      'grantedPoints', 0,
      'houseBalance', null
    );
  end if;

  if p_request_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_request',
      'requestId', null,
      'actorId', v_actor_id,
      'profileId', v_actor_id,
      'accountId', null,
      'transactionId', null,
      'balance', null,
      'grantedPoints', 0,
      'houseBalance', null
    );
  end if;

  if v_actor_is_anonymous is not true then
    return jsonb_build_object(
      'ok', false,
      'code', 'not_anonymous',
      'requestId', p_request_id,
      'actorId', v_actor_id,
      'profileId', v_actor_id,
      'accountId', null,
      'transactionId', null,
      'balance', null,
      'grantedPoints', 0,
      'houseBalance', null
    );
  end if;

  v_user_account_id := private.ensure_profile_and_user_account(v_actor_id);
  v_profile_id := v_actor_id;

  select api_request_id,
         is_replay,
         is_conflict,
         response_code,
         response_body
    into v_api_request_id,
         v_is_replay,
         v_is_conflict,
         v_stored_response_code,
         v_stored_response_body
    from private.register_api_request(
      v_actor_id,
      'bootstrap_points',
      p_request_id,
      v_request_payload
    );

  if v_is_conflict then
    return jsonb_build_object(
      'ok', false,
      'code', 'idempotency_conflict',
      'requestId', p_request_id,
      'actorId', v_actor_id,
      'profileId', v_profile_id,
      'accountId', v_user_account_id,
      'transactionId', null,
      'balance', null,
      'grantedPoints', 0,
      'houseBalance', null
    );
  end if;

  if v_is_replay then
    return v_stored_response_body;
  end if;

  select id, balance
    into v_house_account_id, v_house_balance
    from private.point_accounts
   where account_kind = 'house_treasury'
     and account_ref = 'house_treasury';

  if exists (
    select 1
      from private.point_transactions
     where actor_id = v_actor_id
       and operation = 'bootstrap_points'
  ) then
    select balance
      into v_user_balance
      from private.point_accounts
     where id = v_user_account_id;

    v_response_code := 'already_bootstrapped';
  elsif v_house_balance < 1200 then
    select balance
      into v_user_balance
      from private.point_accounts
     where id = v_user_account_id;

    v_response_code := 'treasury_exhausted';
  else
    v_transaction_id := private.create_point_transfer(
      v_actor_id,
      'bootstrap_points',
      p_request_id,
      v_api_request_id,
      v_house_account_id,
      v_user_account_id,
      1200
    );

    select balance
      into v_user_balance
      from private.point_accounts
     where id = v_user_account_id;

    select balance
      into v_house_balance
      from private.point_accounts
     where id = v_house_account_id;

    v_response_code := 'bootstrapped';
  end if;

  v_response_body := jsonb_build_object(
    'ok', v_response_code in ('bootstrapped', 'already_bootstrapped'),
    'code', v_response_code,
    'requestId', p_request_id,
    'actorId', v_actor_id,
    'profileId', v_profile_id,
    'accountId', v_user_account_id,
    'transactionId', v_transaction_id,
    'balance', v_user_balance,
    'grantedPoints', case when v_response_code = 'bootstrapped' then 1200 else 0 end,
    'houseBalance', v_house_balance
  );

  perform private.store_api_response(v_api_request_id, v_response_code, v_response_body);

  return v_response_body;
end;
$$;
