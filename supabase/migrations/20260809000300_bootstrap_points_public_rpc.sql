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
  v_existing_payload_hash text;
  v_existing_response_body jsonb;
  v_existing_response_code text;
  v_house_account_id uuid;
  v_house_balance integer;
  v_payload_hash text;
  v_profile_id uuid;
  v_request_payload jsonb := jsonb_build_object(
    'grant_amount', 1200,
    'operation', 'bootstrap_points'
  );
  v_response_body jsonb;
  v_response_code text;
  v_transaction_id uuid;
  v_user_account_id uuid;
  v_user_balance integer;
  v_locked_account_count integer;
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

  insert into public.profiles (id)
  values (v_actor_id)
  on conflict (id) do nothing;

  insert into private.point_accounts (account_kind, owner_user_id, balance)
  values ('user', v_actor_id, 0)
  on conflict do nothing;

  select id
    into v_user_account_id
    from private.point_accounts
   where account_kind = 'user'
     and owner_user_id = v_actor_id;

  v_profile_id := v_actor_id;

  v_payload_hash := pg_catalog.encode(
    extensions.digest(v_request_payload::text, 'sha256'),
    'hex'
  );

  insert into private.api_requests (actor_id, operation, request_id, payload_hash)
  values (v_actor_id, 'bootstrap_points', p_request_id, v_payload_hash)
  on conflict do nothing
  returning id into v_api_request_id;

  if v_api_request_id is null then
    select id, payload_hash, response_body, response_code
      into v_api_request_id, v_existing_payload_hash, v_existing_response_body, v_existing_response_code
      from private.api_requests
     where actor_id = v_actor_id
       and operation = 'bootstrap_points'
       and request_id = p_request_id
     for update;

    if v_existing_payload_hash <> v_payload_hash then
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

    return v_existing_response_body;
  end if;

  if v_existing_payload_hash <> v_payload_hash then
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

  select id, balance
    into v_house_account_id, v_house_balance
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
  select count(*)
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
    insert into private.point_transactions (api_request_id, actor_id, operation, request_id)
    values (v_api_request_id, v_actor_id, 'bootstrap_points', p_request_id)
    returning id into v_transaction_id;

    insert into private.point_entries (transaction_id, account_id, amount)
    values
      (v_transaction_id, v_house_account_id, -1200),
      (v_transaction_id, v_user_account_id, 1200);

    perform pg_catalog.set_config('private.allow_balance_update', 'on', true);

    update private.point_accounts
       set balance = balance - 1200,
           updated_at = statement_timestamp()
     where id = v_house_account_id;

    update private.point_accounts
       set balance = balance + 1200,
           updated_at = statement_timestamp()
     where id = v_user_account_id;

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

  update private.api_requests
     set response_code = v_response_code,
         response_body = v_response_body,
         processed_at = statement_timestamp()
   where id = v_api_request_id;

  return v_response_body;
end;
$$;
