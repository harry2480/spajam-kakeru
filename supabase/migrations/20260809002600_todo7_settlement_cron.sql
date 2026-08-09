-- 決済 sweeper を 5 分おきに回す。
--
-- pg_cron が使えない環境（拡張が無い / preload されていない Postgres）でも
-- db reset を落とさないよう、拡張の有無を見てから仕掛ける。
-- 仕掛けられなかった場合は notice を出すだけにして、
-- 運用側が public.sweep_due_declarations() を自前のスケジューラから叩けるようにしておく。

do $$
begin
  if not exists (
    select 1
      from pg_catalog.pg_available_extensions
     where name = 'pg_cron'
  ) then
    raise notice 'pg_cron is unavailable: settlement sweep was NOT scheduled. Call public.sweep_due_declarations() from an external scheduler.';
    return;
  end if;

  execute 'create extension if not exists pg_cron';

  -- 同名 job は差し替えになるので、migration の再適用でも重複しない。
  execute format(
    'select cron.schedule(%L, %L, %L)',
    'canble-settlement-sweep',
    '*/5 * * * *',
    'select private.sweep_due_declarations(200);'
  );
end;
$$;
