create or replace function private.publish_declaration_seed_transaction(
  p_actor_id uuid,
  p_request_id uuid,
  p_api_request_id uuid,
  p_house_account_id uuid,
  p_do_account_id uuid,
  p_no_account_id uuid,
  p_seed_amount integer
)
returns table (
  seed_outcome text,
  seed_transaction_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_house_balance integer;
  v_locked_account_count integer;
  v_total_seed integer := p_seed_amount * 2;
  v_transaction_id uuid;
begin
  if p_seed_amount <= 0 then
    raise exception 'publish seed amount must be positive'
      using errcode = '22023';
  end if;

  if p_house_account_id in (p_do_account_id, p_no_account_id) or p_do_account_id = p_no_account_id then
    raise exception 'publish seed accounts must be distinct'
      using errcode = '22023';
  end if;

  with locked_accounts as (
    select id
      from private.point_accounts
     where id in (p_house_account_id, p_do_account_id, p_no_account_id)
     order by id
     for update
  )
  select pg_catalog.count(*)
    into v_locked_account_count
    from locked_accounts;

  if v_locked_account_count <> 3 then
    raise exception 'publish seed requires house, do, and no accounts to exist'
      using errcode = 'P0001';
  end if;

  select balance
    into v_house_balance
    from private.point_accounts
   where id = p_house_account_id;

  if v_house_balance < v_total_seed then
    perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
    seed_outcome := 'treasury_exhausted';
    seed_transaction_id := null;
    return next;
    return;
  end if;

  insert into private.point_transactions (api_request_id, actor_id, operation, request_id)
  values (p_api_request_id, p_actor_id, 'publish_declaration_seed', p_request_id)
  returning id into v_transaction_id;

  insert into private.point_entries (transaction_id, account_id, amount)
  values
    (v_transaction_id, p_house_account_id, -v_total_seed),
    (v_transaction_id, p_do_account_id, p_seed_amount),
    (v_transaction_id, p_no_account_id, p_seed_amount);

  begin
    perform pg_catalog.set_config('private.allow_balance_update', 'on', true);

    update private.point_accounts
       set balance = balance - v_total_seed,
           updated_at = statement_timestamp()
     where id = p_house_account_id;

    update private.point_accounts
       set balance = balance + p_seed_amount,
           updated_at = statement_timestamp()
     where id = p_do_account_id;

    update private.point_accounts
       set balance = balance + p_seed_amount,
           updated_at = statement_timestamp()
     where id = p_no_account_id;

    perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
  exception
    when others then
      perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
      raise;
  end;

  seed_outcome := 'seeded';
  seed_transaction_id := v_transaction_id;
  return next;
  return;
exception
  when others then
    perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
    raise;
end;
$$;
