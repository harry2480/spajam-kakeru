create or replace function public.settle_declaration(
  p_declaration_id uuid,
  p_outcome text,
  p_reason text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_api_request_id uuid;
  v_declaration public.declarations%rowtype;
  v_evidence public.evidence_submissions%rowtype;
  v_existing_result public.declaration_results%rowtype;
  v_house_account_id uuid;
  v_is_conflict boolean;
  v_is_replay boolean;
  v_loser_account_balance integer;
  v_loser_account_id uuid;
  v_outcome public.declaration_outcome;
  v_request_payload jsonb;
  v_response_body jsonb;
  v_source text;
  v_stored_response_body jsonb;
  v_top_do_bettor_id uuid;
  v_top_no_bettor_id uuid;
  v_transaction_id uuid;
  v_winner_account_balance integer;
  v_winner_account_id uuid;
  v_winning_side public.bet_side;
begin
  if p_declaration_id is null or p_request_id is null or p_reason is null or pg_catalog.length(pg_catalog.btrim(p_reason)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_request', 'declarationId', p_declaration_id, 'outcome', null, 'winningSide', null, 'transactionId', null, 'topDoBettorId', null, 'topNoBettorId', null, 'settledAt', null);
  end if;

  begin
    v_outcome := p_outcome::public.declaration_outcome;
  exception
    when others then
      return jsonb_build_object('ok', false, 'code', 'invalid_outcome', 'declarationId', p_declaration_id, 'outcome', null, 'winningSide', null, 'transactionId', null, 'topDoBettorId', null, 'topNoBettorId', null, 'settledAt', null);
  end;

  select *
    into v_declaration
    from public.declarations
   where id = p_declaration_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'declaration_not_found', 'declarationId', p_declaration_id, 'outcome', null, 'winningSide', null, 'transactionId', null, 'topDoBettorId', null, 'topNoBettorId', null, 'settledAt', null);
  end if;

  select *
    into v_existing_result
    from public.declaration_results
   where declaration_id = p_declaration_id;

  if found then
    return jsonb_build_object('ok', true, 'code', 'settled', 'declarationId', p_declaration_id, 'outcome', v_existing_result.outcome, 'winningSide', v_existing_result.winning_side, 'transactionId', v_existing_result.transaction_id, 'topDoBettorId', v_existing_result.top_do_bettor_id, 'topNoBettorId', v_existing_result.top_no_bettor_id, 'settledAt', v_existing_result.settled_at);
  end if;

  select *
    into v_evidence
    from public.evidence_submissions
   where declaration_id = p_declaration_id;

  if v_declaration.status = 'evidence_submitted' then
    if not found then
      return jsonb_build_object('ok', false, 'code', 'invalid_state', 'declarationId', p_declaration_id, 'outcome', null, 'winningSide', null, 'transactionId', null, 'topDoBettorId', null, 'topNoBettorId', null, 'settledAt', null);
    end if;
    v_source := 'judge_edge';
  elsif v_declaration.status = 'open' and v_outcome = 'failed' and statement_timestamp() > v_declaration.due_at + interval '24 hours' and v_evidence.id is null then
    v_source := 'grace_expired';
  else
    return jsonb_build_object('ok', false, 'code', 'invalid_state', 'declarationId', p_declaration_id, 'outcome', null, 'winningSide', null, 'transactionId', null, 'topDoBettorId', null, 'topNoBettorId', null, 'settledAt', null);
  end if;

  v_request_payload := jsonb_build_object('declarationId', p_declaration_id, 'outcome', v_outcome, 'reason', p_reason, 'source', v_source);

  select api_request_id,
         is_replay,
         is_conflict,
         response_body
    into v_api_request_id,
         v_is_replay,
         v_is_conflict,
         v_stored_response_body
    from private.register_api_request(v_declaration.owner_id, 'settle_declaration', p_request_id, v_request_payload);

  if v_is_conflict then
    return jsonb_build_object('ok', false, 'code', 'idempotency_conflict', 'declarationId', p_declaration_id, 'outcome', null, 'winningSide', null, 'transactionId', null, 'topDoBettorId', null, 'topNoBettorId', null, 'settledAt', null);
  end if;

  if v_is_replay then
    return v_stored_response_body;
  end if;

  if v_outcome = 'achieved' then
    v_winning_side := 'do';
    v_winner_account_id := v_declaration.do_account_id;
    v_loser_account_id := v_declaration.no_account_id;
  else
    v_winning_side := 'no';
    v_winner_account_id := v_declaration.no_account_id;
    v_loser_account_id := v_declaration.do_account_id;
  end if;

  select id
    into v_house_account_id
    from private.point_accounts
   where account_kind = 'house_treasury'
     and account_ref = 'house_treasury';

  select balance
    into v_winner_account_balance
    from private.point_accounts
   where id = v_winner_account_id;

  select balance
    into v_loser_account_balance
    from private.point_accounts
   where id = v_loser_account_id;

  select bettor_id
    into v_top_do_bettor_id
    from public.bets
   where declaration_id = p_declaration_id
     and side = 'do'
   order by amount desc, bettor_id asc
   limit 1;

  select bettor_id
    into v_top_no_bettor_id
    from public.bets
   where declaration_id = p_declaration_id
     and side = 'no'
   order by amount desc, bettor_id asc
   limit 1;

  insert into private.point_transactions (api_request_id, actor_id, operation, request_id)
  values (v_api_request_id, v_declaration.owner_id, 'settle_declaration', p_request_id)
  returning id into v_transaction_id;

  insert into private.point_entries (transaction_id, account_id, amount)
  select v_transaction_id, account_id, amount
    from (
      select v_winner_account_id as account_id, -v_winner_account_balance as amount
      union all
      select v_loser_account_id, -v_loser_account_balance
      union all
      select accounts.id, ((v_winner_account_balance + v_loser_account_balance) * bets.amount) / v_winner_account_balance
        from public.bets as bets
        join private.point_accounts as accounts
          on accounts.account_kind = 'user'
         and accounts.owner_user_id = bets.bettor_id
       where bets.declaration_id = p_declaration_id
         and bets.side = v_winning_side
      union all
      select v_house_account_id,
             (((v_winner_account_balance + v_loser_account_balance) * 100) / v_winner_account_balance)
             + (
               (v_winner_account_balance + v_loser_account_balance)
               - coalesce(
                   (
                     select pg_catalog.sum(((v_winner_account_balance + v_loser_account_balance) * bets.amount) / v_winner_account_balance)
                       from public.bets as bets
                      where bets.declaration_id = p_declaration_id
                        and bets.side = v_winning_side
                   ),
                   0
                 )
               - (((v_winner_account_balance + v_loser_account_balance) * 100) / v_winner_account_balance)
             )
    ) as settlement_entries;

  begin
    perform pg_catalog.set_config('private.allow_balance_update', 'on', true);

    update private.point_accounts as accounts
       set balance = accounts.balance + deltas.amount,
           updated_at = statement_timestamp()
      from (
        select account_id, pg_catalog.sum(amount) as amount
          from private.point_entries
         where transaction_id = v_transaction_id
         group by account_id
      ) as deltas
     where accounts.id = deltas.account_id;

    perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
  exception
    when others then
      perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
      raise;
  end;

  insert into public.declaration_results (
    declaration_id,
    outcome,
    winning_side,
    transaction_id,
    settlement_source,
    settlement_reason,
    top_do_bettor_id,
    top_no_bettor_id,
    settled_at
  )
  values (
    p_declaration_id,
    v_outcome,
    v_winning_side,
    v_transaction_id,
    v_source,
    p_reason,
    v_top_do_bettor_id,
    v_top_no_bettor_id,
    statement_timestamp()
  );

  update public.declarations
     set status = 'settled',
         settled_at = statement_timestamp()
   where id = p_declaration_id;

  v_response_body := jsonb_build_object('ok', true, 'code', 'settled', 'declarationId', p_declaration_id, 'outcome', v_outcome, 'winningSide', v_winning_side, 'transactionId', v_transaction_id, 'topDoBettorId', v_top_do_bettor_id, 'topNoBettorId', v_top_no_bettor_id, 'settledAt', statement_timestamp());

  perform private.store_api_response(v_api_request_id, 'settled', v_response_body);

  return v_response_body;
exception
  when others then
    perform pg_catalog.set_config('private.allow_balance_update', 'off', true);
    raise;
end;
$$;
