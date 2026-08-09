begin;

select plan(2);

select has_function(
  'public',
  'backend_healthcheck',
  array[]::text[],
  'backend_healthcheck exists in public schema'
);

select is(
  public.backend_healthcheck(),
  'ok',
  'backend_healthcheck returns ok'
);

select * from finish();

rollback;
