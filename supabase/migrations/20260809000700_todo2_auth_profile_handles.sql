alter table public.profiles
add column handle text;

create or replace function private.normalize_profile_handle(p_handle text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_handle text := pg_catalog.lower(pg_catalog.btrim(p_handle));
begin
  if v_handle is null or v_handle = '' then
    raise exception 'profile handle is required'
      using errcode = '22023';
  end if;

  if v_handle !~ '^[a-z0-9_]{3,32}$' then
    raise exception 'profile handle must be 3-32 chars of lowercase letters, digits, or underscores'
      using errcode = '22023';
  end if;

  return v_handle;
end;
$$;

create or replace function private.build_default_profile_handle(p_user_id uuid, p_attempt integer)
returns text
language sql
immutable
as $$
  select case
    when p_attempt = 0 then pg_catalog.format(
      'user_%s',
      pg_catalog.substr(pg_catalog.replace(p_user_id::text, '-', ''), 1, 8)
    )
    else pg_catalog.format(
      'user_%s_%s',
      pg_catalog.substr(pg_catalog.replace(p_user_id::text, '-', ''), 1, 8),
      p_attempt
    )
  end;
$$;

create or replace function private.ensure_profile_handle(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt integer := 0;
  v_candidate text;
  v_existing_handle text;
begin
  loop
    select handle
      into v_existing_handle
      from public.profiles
     where id = p_user_id;

    if v_existing_handle is not null then
      return v_existing_handle;
    end if;

    v_candidate := private.build_default_profile_handle(p_user_id, v_attempt);

    begin
      insert into public.profiles (id, handle)
      values (p_user_id, v_candidate)
      on conflict (id) do update
        set handle = excluded.handle
      where public.profiles.handle is null;

      select handle
        into v_existing_handle
        from public.profiles
       where id = p_user_id;

      if v_existing_handle is not null then
        return v_existing_handle;
      end if;
    exception
      when unique_violation then
        v_attempt := v_attempt + 1;

        if v_attempt > 100 then
          raise exception 'failed to allocate a unique default profile handle for %', p_user_id
            using errcode = '23505';
        end if;
    end;
  end loop;
end;
$$;

alter table public.profiles
add constraint profiles_handle_format_check check (
  handle = pg_catalog.lower(handle)
  and handle ~ '^[a-z0-9_]{3,32}$'
);

create unique index profiles_handle_lower_idx
  on public.profiles ((pg_catalog.lower(handle)));

do $$
declare
  v_profile_id uuid;
begin
  for v_profile_id in
    select id
      from public.profiles
     where handle is null
  loop
    perform private.ensure_profile_handle(v_profile_id);
  end loop;
end;
$$;

alter table public.profiles
alter column handle set not null;

create or replace function private.ensure_profile_and_user_account(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account_id uuid;
begin
  perform private.ensure_profile_handle(p_user_id);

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

create or replace function public.get_my_profile()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_balance integer;
  v_created_at timestamptz;
  v_handle text;
begin
  if v_actor_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'unauthenticated',
      'actorId', null,
      'profileId', null,
      'handle', null,
      'balance', null,
      'createdAt', null
    );
  end if;

  perform private.ensure_profile_and_user_account(v_actor_id);

  select p.handle,
         p.created_at,
         a.balance
    into v_handle,
         v_created_at,
         v_balance
    from public.profiles as p
    inner join private.point_accounts as a
      on a.account_kind = 'user'
     and a.owner_user_id = p.id
   where p.id = v_actor_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'profile_loaded',
    'actorId', v_actor_id,
    'profileId', v_actor_id,
    'handle', v_handle,
    'balance', v_balance,
    'createdAt', v_created_at
  );
end;
$$;

create or replace function public.update_my_profile_handle(p_handle text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_balance integer;
  v_normalized_handle text;
begin
  if v_actor_id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'unauthenticated',
      'actorId', null,
      'profileId', null,
      'handle', null,
      'balance', null
    );
  end if;

  perform private.ensure_profile_and_user_account(v_actor_id);

  begin
    v_normalized_handle := private.normalize_profile_handle(p_handle);

    update public.profiles
       set handle = v_normalized_handle
     where id = v_actor_id;
  exception
    when sqlstate '22023' then
      return jsonb_build_object(
        'ok', false,
        'code', 'invalid_handle',
        'actorId', v_actor_id,
        'profileId', v_actor_id,
        'handle', null,
        'balance', null
      );
    when unique_violation then
      return jsonb_build_object(
        'ok', false,
        'code', 'handle_taken',
        'actorId', v_actor_id,
        'profileId', v_actor_id,
        'handle', v_normalized_handle,
        'balance', null
      );
  end;

  select balance
    into v_balance
    from private.point_accounts
   where account_kind = 'user'
     and owner_user_id = v_actor_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'handle_updated',
    'actorId', v_actor_id,
    'profileId', v_actor_id,
    'handle', v_normalized_handle,
    'balance', v_balance
  );
end;
$$;

revoke execute on function public.get_my_profile() from public;
revoke execute on function public.get_my_profile() from anon;
grant execute on function public.get_my_profile() to authenticated;

revoke execute on function public.update_my_profile_handle(text) from public;
revoke execute on function public.update_my_profile_handle(text) from anon;
grant execute on function public.update_my_profile_handle(text) to authenticated;
