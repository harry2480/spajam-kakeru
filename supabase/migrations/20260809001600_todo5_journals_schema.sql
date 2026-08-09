do $$
begin
  if not exists (
    select 1
      from pg_type
      join pg_namespace on pg_namespace.oid = pg_type.typnamespace
     where pg_namespace.nspname = 'public'
       and pg_type.typname = 'journal_reaction_kind'
  ) then
    create type public.journal_reaction_kind as enum ('cheer', 'doubt', 'free', 'trust');
  end if;
end
$$;

create table public.journals (
  id uuid primary key default extensions.gen_random_uuid(),
  declaration_id uuid not null references public.declarations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (
    pg_catalog.length(pg_catalog.btrim(body)) between 1 and 500
  ),
  created_at timestamptz not null default statement_timestamp(),
  journal_date_jst date generated always as (((created_at at time zone 'Asia/Tokyo')::date)) stored,
  version integer not null default 1 check (version > 0),
  unique (declaration_id, journal_date_jst)
);

create index journals_declaration_created_idx
  on public.journals (declaration_id, created_at desc);

create table public.journal_reactions (
  journal_id uuid not null references public.journals (id) on delete cascade,
  reactor_id uuid not null references auth.users (id) on delete cascade,
  reaction public.journal_reaction_kind not null,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (journal_id, reactor_id)
);

create table public.journal_reaction_stats (
  journal_id uuid primary key references public.journals (id) on delete cascade,
  cheer_count integer not null default 0 check (cheer_count >= 0),
  doubt_count integer not null default 0 check (doubt_count >= 0),
  free_count integer not null default 0 check (free_count >= 0),
  trust_count integer not null default 0 check (trust_count >= 0),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create or replace function private.block_journal_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'journals are immutable after create'
    using errcode = '23514';
end;
$$;

create trigger journals_immutable_guard
before update or delete on public.journals
for each row
execute function private.block_journal_mutation();

create or replace function private.seed_journal_reaction_stats()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.journal_reaction_stats (journal_id)
  values (new.id);
  return new;
end;
$$;

create trigger journals_seed_reaction_stats
after insert on public.journals
for each row
execute function private.seed_journal_reaction_stats();

create or replace view public.declaration_journals as
select
  journals.id,
  journals.declaration_id,
  profiles.handle as owner_handle,
  journals.body,
  journals.created_at,
  journals.journal_date_jst,
  declarations.status as declaration_status,
  journal_reaction_stats.version,
  journal_reaction_stats.cheer_count,
  journal_reaction_stats.doubt_count,
  journal_reaction_stats.free_count,
  journal_reaction_stats.trust_count,
  journal_reactions.reaction::text as caller_reaction
from public.journals as journals
join public.declarations as declarations
  on declarations.id = journals.declaration_id
join public.profiles as profiles
  on profiles.id = journals.owner_id
join public.journal_reaction_stats as journal_reaction_stats
  on journal_reaction_stats.journal_id = journals.id
left join public.journal_reactions as journal_reactions
  on journal_reactions.journal_id = journals.id
 and journal_reactions.reactor_id = auth.uid()
where declarations.status in ('open', 'evidence_submitted', 'settled');
