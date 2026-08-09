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
  v_locked_account_count integer;
  v_profile_id uuid;
  v_request_payload jsonb := jsonb_build_object(
    'grant_amount', 1200,
    'operation', 'bootstrap_points'
  );
  v_response_body jsonb;
  v_response_code text;
  v_stored_response_body jsonb;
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
         response_body
    into v_api_request_id,
         v_is_replay,
         v_is_conflict,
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

  select id
    into v_house_account_id
    from private.point_accounts
   where account_kind = 'house_treasury'
     and account_ref = 'house_treasury';

  with locked_accounts as (
    select id
      from private.point_accounts
     where id in (v_house_account_id, v_user_account_id)
     order by id
     for update
  )
  select pg_catalog.count(*)
    into v_locked_account_count
    from locked_accounts;

  if v_locked_account_count <> 2 then
    raise exception 'bootstrap requires house and user accounts to exist'
      using errcode = 'P0001';
  end if;

  select balance
    into v_house_balance
    from private.point_accounts
   where id = v_house_account_id;

  select balance
    into v_user_balance
    from private.point_accounts
   where id = v_user_account_id;

  if exists (
    select 1
      from private.point_transactions
     where actor_id = v_actor_id
       and operation = 'bootstrap_points'
  ) then
    v_response_code := 'already_bootstrapped';
  elsif v_house_balance < 1200 then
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
