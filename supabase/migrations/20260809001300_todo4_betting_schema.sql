do $$
begin
  if not exists (
    select 1
      from pg_type
      join pg_namespace on pg_namespace.oid = pg_type.typnamespace
     where pg_namespace.nspname = 'public'
       and pg_type.typname = 'bet_side'
  ) then
    create type public.bet_side as enum ('do', 'no');
  end if;
end
$$;

create table public.bets (
  id uuid primary key default extensions.gen_random_uuid(),
  declaration_id uuid not null references public.declarations (id) on delete cascade,
  bettor_id uuid not null references auth.users (id) on delete cascade,
  side public.bet_side not null,
  amount integer not null check (amount > 0),
  transaction_id uuid not null unique references private.point_transactions (id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  unique (declaration_id, bettor_id)
);

create index bets_declaration_created_idx
  on public.bets (declaration_id, created_at);

alter table public.bets enable row level security;

create or replace view public.my_bets as
select
  bets.declaration_id,
  bets.side,
  bets.amount,
  bets.created_at
from public.bets as bets
where bets.bettor_id = auth.uid();

create or replace function private.place_bet_transfer(
  p_actor_id uuid,
  p_request_id uuid,
  p_api_request_id uuid,
  p_user_account_id uuid,
  p_selected_account_id uuid,
  p_other_account_id uuid,
  p_amount integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_locked_account_count integer;
  v_transaction_id uuid;
  v_user_balance integer;
begin
  if p_amount <= 0 then
    raise exception 'bet amount must be positive'
      using errcode = '22023';
  end if;

  if p_user_account_id in (p_selected_account_id, p_other_account_id)
     or p_selected_account_id = p_other_account_id then
    raise exception 'bet transfer accounts must be distinct'
      using errcode = '22023';
  end if;

  with locked_accounts as (
    select id
      from private.point_accounts
     where id in (p_user_account_id, p_selected_account_id, p_other_account_id)
     order by id
     for update
  )
  select pg_catalog.count(*)
    into v_locked_account_count
    from locked_accounts;

  if v_locked_account_count <> 3 then
    raise exception 'bet transfer requires user, selected, and opposite accounts to exist'
      using errcode = 'P0001';
  end if;

  select balance
    into v_user_balance
    from private.point_accounts
   where id = p_user_account_id;

  if v_user_balance < p_amount then
    raise exception 'insufficient balance for bet'
      using errcode = '23514';
  end if;

  insert into private.point_transactions (api_request_id, actor_id, operation, request_id)
  values (p_api_request_id, p_actor_id, 'place_bet', p_request_id)
  returning id into v_transaction_id;

  insert into private.point_entries (transaction_id, account_id, amount)
  values
    (v_transaction_id, p_user_account_id, -p_amount),
    (v_transaction_id, p_selected_account_id, p_amount);

  begin
    perform pg_catalog.set_config('private.allow_balance_update', 'on', true);

    update private.point_accounts
       set balance = balance - p_amount,
           updated_at = statement_timestamp()
     where id = p_user_account_id;

    update private.point_accounts
       set balance = balance + p_amount,
           updated_at = statement_timestamp()
     where id = p_selected_account_id;

    perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
  exception
    when others then
      perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
      raise;
  end;

  return v_transaction_id;
exception
  when others then
    perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
    raise;
end;
$$;
