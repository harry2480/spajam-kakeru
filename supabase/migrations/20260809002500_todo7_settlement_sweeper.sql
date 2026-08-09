-- 締切を過ぎた宣言を自動で決済する。
--
-- judge-declaration Edge Function は宣言者本人の JWT を検証して forbidden_owner を返すため、
-- スケジューラからは呼べない。settle_declaration は security definer で auth.uid() を
-- 一切見ないので、DB 側からそのまま叩ける。掃除役はここに置く。
--
-- 拾う状態は 2 つだけ。どちらも settle_declaration 側のガードと同じ条件にしてある。
--   1. open のまま猶予 24h を過ぎ、証拠が無い            → failed  (settle 側 'grace_expired')
--   2. evidence_submitted のまま本人が判定せず締切超過   → achieved (settle 側 'judge_edge')

create or replace function private.sweep_due_declarations(p_limit integer default 200)
returns setof jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate record;
  v_outcome text;
  v_reason text;
  v_request_id uuid;
  v_response jsonb;
begin
  if p_limit is null or p_limit <= 0 then
    return;
  end if;

  for v_candidate in
    select declarations.id as candidate_id,
           declarations.status as candidate_status
      from public.declarations as declarations
      left join public.evidence_submissions as evidence_submissions
        on evidence_submissions.declaration_id = declarations.id
     where (
             declarations.status = 'open'
             and evidence_submissions.id is null
             and statement_timestamp() > declarations.due_at + interval '24 hours'
           )
        or (
             declarations.status = 'evidence_submitted'
             and evidence_submissions.id is not null
             and statement_timestamp() > declarations.due_at
           )
     order by declarations.due_at
     limit p_limit
  loop
    if v_candidate.candidate_status = 'evidence_submitted' then
      v_outcome := 'achieved';
      v_reason := 'sweeper: evidence present after deadline';
    else
      v_outcome := 'failed';
      v_reason := 'sweeper: grace window expired without evidence';
    end if;

    -- request id は (宣言, 結果) から決まる。同じ掃除を何度流しても
    -- register_api_request が replay として畳むので、二重決済にならない。
    -- outcome を混ぜているのは、open → evidence_submitted と状態が動いたときに
    -- 同じ request id で payload だけ変わって idempotency_conflict になるのを避けるため。
    v_request_id := md5('canble_settlement_sweep:' || v_candidate.candidate_id::text || ':' || v_outcome)::uuid;

    v_response := public.settle_declaration(
      v_candidate.candidate_id,
      v_outcome,
      v_reason,
      v_request_id
    );

    return next jsonb_build_object(
      'declarationId', v_candidate.candidate_id,
      'outcome', v_outcome,
      'ok', v_response -> 'ok',
      'code', v_response ->> 'code'
    );
  end loop;

  return;
end;
$$;

-- スケジューラを持ち込めない環境（ハッカソン当日のデモなど）で手で叩けるように、
-- service_role だけが実行できる薄いラッパを public に出す。
create or replace function public.sweep_due_declarations(p_limit integer default 200)
returns setof jsonb
language sql
security definer
set search_path = ''
as $$
  select sweep.result
    from private.sweep_due_declarations(p_limit) as sweep(result);
$$;

revoke execute on function private.sweep_due_declarations(integer) from public;
revoke execute on function private.sweep_due_declarations(integer) from anon;
revoke execute on function private.sweep_due_declarations(integer) from authenticated;

revoke execute on function public.sweep_due_declarations(integer) from public;
revoke execute on function public.sweep_due_declarations(integer) from anon;
revoke execute on function public.sweep_due_declarations(integer) from authenticated;

grant execute on function public.sweep_due_declarations(integer) to service_role;
