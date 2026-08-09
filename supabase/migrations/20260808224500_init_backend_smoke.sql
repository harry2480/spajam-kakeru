create extension if not exists pgtap with schema extensions;

create or replace function public.backend_healthcheck()
returns text
language sql
stable
as $$
  select 'ok'::text;
$$;

grant execute on function public.backend_healthcheck() to anon;
grant execute on function public.backend_healthcheck() to authenticated;
grant execute on function public.backend_healthcheck() to service_role;

comment on function public.backend_healthcheck() is
  'Minimal backend smoke RPC for local Supabase verification.';
