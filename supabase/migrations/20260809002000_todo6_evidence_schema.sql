do $$
begin
  if not exists (
    select 1
      from pg_type
      join pg_namespace on pg_namespace.oid = pg_type.typnamespace
     where pg_namespace.nspname = 'public'
       and pg_type.typname = 'declaration_outcome'
  ) then
    create type public.declaration_outcome as enum ('achieved', 'failed');
  end if;
end
$$;

create table public.evidence_submissions (
  id uuid primary key default extensions.gen_random_uuid(),
  declaration_id uuid not null unique references public.declarations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  bucket_id text not null default 'evidence' check (bucket_id = 'evidence'),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  submitted_at timestamptz not null default statement_timestamp()
);

create table public.declaration_results (
  declaration_id uuid primary key references public.declarations (id) on delete cascade,
  outcome public.declaration_outcome not null,
  winning_side public.bet_side not null,
  transaction_id uuid not null unique references private.point_transactions (id) on delete restrict,
  settlement_source text not null check (settlement_source in ('judge_edge', 'grace_expired')),
  settlement_reason text not null check (pg_catalog.length(pg_catalog.btrim(settlement_reason)) > 0),
  top_do_bettor_id uuid references auth.users (id) on delete set null,
  top_no_bettor_id uuid references auth.users (id) on delete set null,
  settled_at timestamptz not null default statement_timestamp()
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'evidence',
  'evidence',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
   set name = excluded.name,
       public = excluded.public,
       file_size_limit = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types,
       updated_at = statement_timestamp();

create or replace function private.enforce_declaration_state_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'UPDATE' or new.status = old.status then
    return new;
  end if;

  case old.status
    when 'draft_review' then
      if new.status not in ('approved', 'rejected') then
        raise exception 'invalid declaration state transition: % -> %', old.status, new.status
          using errcode = '23514';
      end if;
    when 'approved' then
      if new.status <> 'open' then
        raise exception 'invalid declaration state transition: % -> %', old.status, new.status
          using errcode = '23514';
      end if;
    when 'open' then
      if new.status not in ('evidence_submitted', 'settled') then
        raise exception 'invalid declaration state transition: % -> %', old.status, new.status
          using errcode = '23514';
      end if;
    when 'evidence_submitted' then
      if new.status <> 'settled' then
        raise exception 'invalid declaration state transition: % -> %', old.status, new.status
          using errcode = '23514';
      end if;
    else
      raise exception 'invalid declaration state transition: % -> %', old.status, new.status
        using errcode = '23514';
  end case;

  return new;
end;
$$;
