create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;

create type private.point_account_kind as enum (
  'house_treasury',
  'user',
  'declaration_escrow'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default statement_timestamp()
);

create table private.point_accounts (
  id uuid primary key default extensions.gen_random_uuid(),
  account_kind private.point_account_kind not null,
  owner_user_id uuid references auth.users (id) on delete cascade,
  account_ref text,
  balance integer not null default 0 check (balance >= 0),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  check (
    (
      account_kind = 'user'
      and owner_user_id is not null
      and account_ref is null
    )
    or (
      account_kind <> 'user'
      and owner_user_id is null
      and account_ref is not null
    )
  )
);

create unique index point_accounts_user_owner_idx
  on private.point_accounts (owner_user_id)
  where account_kind = 'user';

create unique index point_accounts_system_ref_idx
  on private.point_accounts (account_kind, account_ref)
  where account_ref is not null;

create table private.api_requests (
  id uuid primary key default extensions.gen_random_uuid(),
  actor_id uuid not null references auth.users (id) on delete restrict,
  operation text not null check (pg_catalog.length(operation) > 0),
  request_id uuid not null,
  payload_hash text not null check (pg_catalog.length(payload_hash) > 0),
  response_code text,
  response_body jsonb,
  created_at timestamptz not null default statement_timestamp(),
  processed_at timestamptz,
  unique (actor_id, operation, request_id)
);

create table private.point_transactions (
  id uuid primary key default extensions.gen_random_uuid(),
  api_request_id uuid not null references private.api_requests (id) on delete restrict,
  actor_id uuid not null references auth.users (id) on delete restrict,
  operation text not null check (pg_catalog.length(operation) > 0),
  request_id uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  unique (actor_id, operation, request_id)
);

create index point_transactions_api_request_idx
  on private.point_transactions (api_request_id);

create table private.point_entries (
  id uuid primary key default extensions.gen_random_uuid(),
  transaction_id uuid not null references private.point_transactions (id) on delete cascade,
  account_id uuid not null references private.point_accounts (id) on delete restrict,
  amount integer not null check (amount <> 0),
  created_at timestamptz not null default statement_timestamp(),
  unique (transaction_id, account_id)
);

create index point_entries_transaction_idx
  on private.point_entries (transaction_id);
