alter table public.journals enable row level security;
alter table public.journal_reactions enable row level security;
alter table public.journal_reaction_stats enable row level security;

create or replace function private.is_visible_journal_declaration(
  p_declaration_id uuid
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.declarations
     where declarations.id = p_declaration_id
       and declarations.status in ('open', 'evidence_submitted', 'settled')
  );
$$;

create policy journals_visible_read
on public.journals
for select
to authenticated
using (private.is_visible_journal_declaration(declaration_id));

create policy journal_reaction_stats_visible_read
on public.journal_reaction_stats
for select
to authenticated
using (
  exists (
    select 1
      from public.journals
     where journals.id = journal_reaction_stats.journal_id
       and private.is_visible_journal_declaration(journals.declaration_id)
  )
);

revoke all on table public.journals from public;
revoke all on table public.journals from anon;
revoke all on table public.journals from authenticated;
revoke all on table public.journal_reactions from public;
revoke all on table public.journal_reactions from anon;
revoke all on table public.journal_reactions from authenticated;
revoke all on table public.journal_reaction_stats from public;
revoke all on table public.journal_reaction_stats from anon;
revoke all on table public.journal_reaction_stats from authenticated;
revoke all on table public.declaration_journals from public;
revoke all on table public.declaration_journals from anon;
revoke all on table public.declaration_journals from authenticated;

revoke execute on function private.block_journal_mutation() from public;
revoke execute on function private.block_journal_mutation() from anon;
revoke execute on function private.block_journal_mutation() from authenticated;
revoke execute on function private.seed_journal_reaction_stats() from public;
revoke execute on function private.seed_journal_reaction_stats() from anon;
revoke execute on function private.seed_journal_reaction_stats() from authenticated;
revoke execute on function private.journal_response(uuid, text, uuid) from public;
revoke execute on function private.journal_response(uuid, text, uuid) from anon;
revoke execute on function private.journal_response(uuid, text, uuid) from authenticated;
revoke execute on function private.is_visible_journal_declaration(uuid) from public;
revoke execute on function private.is_visible_journal_declaration(uuid) from anon;
revoke execute on function public.post_journal(uuid, text, uuid) from public;
revoke execute on function public.post_journal(uuid, text, uuid) from anon;
revoke execute on function public.react_to_journal(uuid, text, uuid) from public;
revoke execute on function public.react_to_journal(uuid, text, uuid) from anon;

grant execute on function private.is_visible_journal_declaration(uuid) to authenticated;
grant select (id, declaration_id, body, created_at, journal_date_jst, version)
on table public.journals to authenticated;
grant select on table public.journal_reaction_stats to authenticated;
grant select on table public.declaration_journals to authenticated;
grant execute on function public.post_journal(uuid, text, uuid) to authenticated;
grant execute on function public.react_to_journal(uuid, text, uuid) to authenticated;

do $$
begin
  if exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'journals'
  ) then
    execute 'alter publication supabase_realtime drop table public.journals';
  end if;

  execute 'alter publication supabase_realtime add table public.journals (id, declaration_id, body, created_at, version)';

  if not exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'journal_reaction_stats'
  ) then
    execute 'alter publication supabase_realtime add table public.journal_reaction_stats';
  end if;
end
$$;
