begin;

select plan(9);

select has_column(
  'public',
  'profiles',
  'handle',
  'profiles exposes a handle column for public profile identity'
);

select col_type_is(
  'public',
  'profiles',
  'handle',
  'text',
  'profiles.handle uses text'
);

insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  (
    '11111111-0000-0000-0000-0000000000a1',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  ),
  (
    '11111111-0000-0000-0000-0000000000b2',
    'authenticated',
    'authenticated',
    '{"provider":"anonymous","providers":["anonymous"]}',
    '{}',
    true
  );

select is(
  (select handle from public.profiles where id = '11111111-0000-0000-0000-0000000000a1'),
  'user_11111111',
  'first colliding uuid prefix keeps the base default handle'
);

select is(
  (select handle from public.profiles where id = '11111111-0000-0000-0000-0000000000b2'),
  'user_11111111_1',
  'second colliding uuid prefix gets a deterministic retry suffix'
);

set local role authenticated;

select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-0000000000a1', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-0000-0000-0000-0000000000a1","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.bootstrap_points('81000000-0000-0000-0000-000000000001') ->> 'code',
  'bootstrapped',
  'anonymous bootstrap still succeeds after handle allocation changes'
);

select is(
  public.get_my_profile() ->> 'handle',
  'user_11111111',
  'get_my_profile returns the caller handle'
);

select is(
  public.get_my_profile() ->> 'balance',
  '1200',
  'get_my_profile returns the caller balance'
);

select is(
  public.update_my_profile_handle('Alpha_007') ->> 'handle',
  'alpha_007',
  'update_my_profile_handle normalizes mixed-case handles to lowercase'
);

select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-0000000000b2', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-0000-0000-0000-0000000000b2","role":"authenticated","is_anonymous":true}',
  true
);

select is(
  public.update_my_profile_handle('alpha_007') ->> 'code',
  'handle_taken',
  'handle updates reject case-insensitive duplicates with a stable code'
);

select * from finish();

rollback;
