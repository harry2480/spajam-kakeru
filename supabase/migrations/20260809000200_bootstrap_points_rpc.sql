create or replace function private.register_api_request(
  p_actor_id uuid,
  p_operation text,
  p_request_id uuid,
  p_payload jsonb
)
returns table (
  api_request_id uuid,
  payload_hash text,
  is_replay boolean,
  is_conflict boolean,
  response_code text,
  response_body jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload_hash text := private.hash_payload(p_payload);
begin
  insert into private.api_requests (actor_id, operation, request_id, payload_hash)
  values (p_actor_id, p_operation, p_request_id, v_payload_hash)
  on conflict do nothing
  returning
    private.api_requests.id,
    private.api_requests.payload_hash,
    false,
    false,
    null::text,
    null::jsonb
  into api_request_id, payload_hash, is_replay, is_conflict, response_code, response_body;

  if found then
    return next;
    return;
  end if;

  select api_requests.id,
         api_requests.payload_hash,
         api_requests.response_code,
         api_requests.response_body
    into api_request_id,
         payload_hash,
         response_code,
         response_body
    from private.api_requests as api_requests
   where actor_id = p_actor_id
     and operation = p_operation
     and request_id = p_request_id
   for update;

  is_replay := payload_hash = v_payload_hash;
  is_conflict := payload_hash <> v_payload_hash;

  return next;
end;
$$;

create or replace function private.store_api_response(
  p_api_request_id uuid,
  p_response_code text,
  p_response_body jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.api_requests
     set response_code = p_response_code,
         response_body = p_response_body,
         processed_at = statement_timestamp()
   where id = p_api_request_id;
$$;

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

  return v_transaction_id;
end;
$$;
