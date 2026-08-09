do $$
begin
  if not exists (
    select 1
      from pg_type
      join pg_namespace on pg_namespace.oid = pg_type.typnamespace
     where pg_namespace.nspname = 'public'
       and pg_type.typname = 'declaration_deadline_kind'
  ) then
    create type public.declaration_deadline_kind as enum (
      'in_3_days',
      'this_sunday_2359_jst',
      'end_of_month_jst'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
      from pg_type
      join pg_namespace on pg_namespace.oid = pg_type.typnamespace
     where pg_namespace.nspname = 'public'
       and pg_type.typname = 'declaration_state'
  ) then
    create type public.declaration_state as enum (
      'draft_review',
      'rejected',
      'approved',
      'open',
      'evidence_submitted',
      'settled'
    );
  end if;
end
$$;

create table public.declarations (
  id uuid primary key default extensions.gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (pg_catalog.length(pg_catalog.btrim(body)) > 0),
  deadline_kind public.declaration_deadline_kind not null,
  due_at timestamptz not null,
  proof_requirement text not null default 'photo_or_document',
  status public.declaration_state not null default 'draft_review',
  review_reason_code text check (review_reason_code in ('verifiable', 'unverifiable')),
  review_summary text,
  created_at timestamptz not null default statement_timestamp(),
  reviewed_at timestamptz,
  published_at timestamptz,
  settled_at timestamptz,
  do_account_id uuid not null unique references private.point_accounts (id) on delete restrict,
  no_account_id uuid not null unique references private.point_accounts (id) on delete restrict,
  check (do_account_id <> no_account_id),
  check (
    (
      status = 'draft_review'
      and reviewed_at is null
      and published_at is null
      and settled_at is null
      and review_reason_code is null
    )
    or (
      status = 'rejected'
      and reviewed_at is not null
      and published_at is null
      and settled_at is null
      and review_reason_code = 'unverifiable'
    )
    or (
      status = 'approved'
      and reviewed_at is not null
      and published_at is null
      and settled_at is null
      and review_reason_code = 'verifiable'
    )
    or (
      status = 'open'
      and reviewed_at is not null
      and published_at is not null
      and settled_at is null
      and review_reason_code = 'verifiable'
    )
    or (
      status = 'evidence_submitted'
      and reviewed_at is not null
      and published_at is not null
      and settled_at is null
      and review_reason_code = 'verifiable'
    )
    or (
      status = 'settled'
      and reviewed_at is not null
      and published_at is not null
      and settled_at is not null
      and review_reason_code = 'verifiable'
    )
  )
);

create unique index declarations_owner_active_idx
  on public.declarations (owner_id)
  where status in ('draft_review', 'approved', 'open', 'evidence_submitted');

create table public.declaration_stats (
  declaration_id uuid primary key references public.declarations (id) on delete cascade,
  do_points integer not null check (do_points >= 0),
  no_points integer not null check (no_points >= 0),
  do_count integer not null check (do_count >= 0),
  no_count integer not null check (no_count >= 0),
  version integer not null check (version >= 0),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create or replace function private.resolve_declaration_due_at(
  p_deadline_kind text,
  p_reference_time timestamptz
)
returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  v_reference_jst timestamp without time zone := p_reference_time at time zone 'Asia/Tokyo';
  v_candidate timestamp without time zone;
  v_cutoff timestamp without time zone;
  v_reference_date date := v_reference_jst::date;
begin
  case p_deadline_kind
    when 'in_3_days' then
      v_candidate := pg_catalog.date_trunc('minute', v_reference_jst + interval '3 days')
        + interval '1 minute'
        - interval '1 microsecond';
      return v_candidate at time zone 'Asia/Tokyo';
    when 'this_sunday_2359_jst' then
      v_cutoff := (
        v_reference_date
        + ((7 - extract(dow from v_reference_jst)::integer) % 7)
        + time '23:59:00'
      )::timestamp;
      v_candidate := (
        v_reference_date
        + ((7 - extract(dow from v_reference_jst)::integer) % 7)
        + time '23:59:59.999999'
      )::timestamp;

      if v_reference_jst >= v_cutoff then
        v_candidate := v_candidate + interval '7 days';
      end if;

      return v_candidate at time zone 'Asia/Tokyo';
    when 'end_of_month_jst' then
      v_cutoff := (
        pg_catalog.date_trunc('month', v_reference_jst)
        + interval '1 month'
        - interval '1 minute'
      )::timestamp;
      v_candidate := (
        pg_catalog.date_trunc('month', v_reference_jst)
        + interval '1 month'
        - interval '1 microsecond'
      )::timestamp;

      if v_reference_jst >= v_cutoff then
        v_candidate := (
          pg_catalog.date_trunc('month', v_reference_jst)
          + interval '2 month'
          - interval '1 microsecond'
        )::timestamp;
      end if;

      return v_candidate at time zone 'Asia/Tokyo';
    else
      return null;
  end case;
end;
$$;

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
      if new.status <> 'evidence_submitted' then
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

create trigger declarations_state_transition_guard
before update on public.declarations
for each row
execute function private.enforce_declaration_state_transition();

create or replace view public.declaration_cards as
select
  declarations.id,
  profiles.handle as owner_handle,
  declarations.body,
  declarations.deadline_kind,
  declarations.due_at,
  declarations.proof_requirement,
  declarations.status,
  declaration_stats.do_points,
  declaration_stats.no_points,
  declaration_stats.do_count,
  declaration_stats.no_count,
  declaration_stats.version,
  declarations.created_at,
  declarations.reviewed_at,
  declarations.published_at
from public.declarations as declarations
join public.profiles as profiles
  on profiles.id = declarations.owner_id
join public.declaration_stats as declaration_stats
  on declaration_stats.declaration_id = declarations.id
where declarations.status in ('open', 'evidence_submitted', 'settled');
