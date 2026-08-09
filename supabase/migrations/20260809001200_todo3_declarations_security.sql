alter table public.declarations enable row level security;
alter table public.declaration_stats enable row level security;

create policy declarations_owner_read
on public.declarations
for select
to authenticated
using (owner_id = auth.uid());

create policy declarations_public_floor_read
on public.declarations
for select
to authenticated
using (status in ('open', 'evidence_submitted', 'settled'));

create policy declaration_stats_visible_read
on public.declaration_stats
for select
to authenticated
using (
  exists (
    select 1
      from public.declarations
     where declarations.id = declaration_stats.declaration_id
       and (
         declarations.owner_id = auth.uid()
         or declarations.status in ('open', 'evidence_submitted', 'settled')
       )
  )
);

revoke all on table public.declarations from public;
revoke all on table public.declarations from anon;
revoke all on table public.declarations from authenticated;
revoke all on table public.declaration_stats from public;
revoke all on table public.declaration_stats from anon;
revoke all on table public.declaration_stats from authenticated;
revoke all on table public.declaration_cards from public;
revoke all on table public.declaration_cards from anon;
revoke all on table public.declaration_cards from authenticated;

revoke execute on function private.resolve_declaration_due_at(text, timestamptz) from public;
revoke execute on function private.resolve_declaration_due_at(text, timestamptz) from anon;
revoke execute on function private.resolve_declaration_due_at(text, timestamptz) from authenticated;
revoke execute on function private.enforce_declaration_state_transition() from public;
revoke execute on function private.enforce_declaration_state_transition() from anon;
revoke execute on function private.enforce_declaration_state_transition() from authenticated;
revoke execute on function private.classify_declaration_review(text) from public;
revoke execute on function private.classify_declaration_review(text) from anon;
revoke execute on function private.classify_declaration_review(text) from authenticated;
revoke execute on function private.create_declaration_escrow_accounts(uuid) from public;
revoke execute on function private.create_declaration_escrow_accounts(uuid) from anon;
revoke execute on function private.create_declaration_escrow_accounts(uuid) from authenticated;
revoke execute on function private.publish_declaration_seed_transaction(uuid, uuid, uuid, uuid, uuid, uuid, integer) from public;
revoke execute on function private.publish_declaration_seed_transaction(uuid, uuid, uuid, uuid, uuid, uuid, integer) from anon;
revoke execute on function private.publish_declaration_seed_transaction(uuid, uuid, uuid, uuid, uuid, uuid, integer) from authenticated;

revoke execute on function public.create_reviewed_declaration(uuid, text, text, uuid) from public;
revoke execute on function public.create_reviewed_declaration(uuid, text, text, uuid) from anon;
revoke execute on function public.create_reviewed_declaration(uuid, text, text, uuid) from authenticated;
revoke execute on function public.publish_declaration(uuid, uuid) from public;
revoke execute on function public.publish_declaration(uuid, uuid) from anon;

grant execute on function public.create_reviewed_declaration(uuid, text, text, uuid) to service_role;
grant execute on function public.publish_declaration(uuid, uuid) to authenticated;
grant select on table public.declaration_cards to authenticated;
