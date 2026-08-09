create or replace function private.hash_payload(p_payload jsonb)
returns text
language sql
immutable
as $$
  select pg_catalog.encode(
    extensions.digest(coalesce(p_payload, 'null'::jsonb)::text, 'sha256'),
    'hex'
  );
$$;

create or replace function private.enforce_point_account_balance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.balance is distinct from old.balance
    and coalesce(pg_catalog.current_setting('private.allow_balance_update', true), '') <> 'on'
  then
    raise exception 'point_accounts.balance may only change through the ledger transfer path'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger point_accounts_balance_guard
before update of balance on private.point_accounts
for each row
execute function private.enforce_point_account_balance_guard();

create or replace function private.assert_point_transaction_balanced()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transaction_id uuid;
  v_entry_count integer;
  v_entry_sum integer;
begin
  if tg_table_name = 'point_transactions' then
    v_transaction_id := coalesce(new.id, old.id);
  else
    v_transaction_id := coalesce(new.transaction_id, old.transaction_id);
  end if;

  select count(*), coalesce(sum(amount), 0)
    into v_entry_count, v_entry_sum
    from private.point_entries
   where transaction_id = v_transaction_id;

  if v_entry_count < 2 then
    raise exception 'point transaction % must have at least two entries', v_transaction_id
      using errcode = '23514';
  end if;

  if v_entry_sum <> 0 then
    raise exception 'point transaction % is unbalanced by %', v_transaction_id, v_entry_sum
      using errcode = '23514';
  end if;

  return null;
end;
$$;

create constraint trigger point_entries_balance_check
after insert or update or delete on private.point_entries
deferrable initially deferred
for each row
execute function private.assert_point_transaction_balanced();

create constraint trigger point_transactions_balance_check
after insert on private.point_transactions
deferrable initially deferred
for each row
execute function private.assert_point_transaction_balanced();

create or replace function private.ensure_profile_and_user_account(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account_id uuid;
begin
  insert into public.profiles (id)
  values (p_user_id)
  on conflict (id) do nothing;

  insert into private.point_accounts (account_kind, owner_user_id, balance)
  values ('user', p_user_id, 0)
  on conflict do nothing;

  select id
    into v_account_id
    from private.point_accounts
   where account_kind = 'user'
     and owner_user_id = p_user_id;

  return v_account_id;
end;
$$;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.ensure_profile_and_user_account(new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function private.handle_new_auth_user();

insert into private.point_accounts (account_kind, account_ref, balance)
values ('house_treasury', 'house_treasury', 1000000000)
on conflict do nothing;
