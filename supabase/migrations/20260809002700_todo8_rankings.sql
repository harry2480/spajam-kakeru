-- 順位画面の 2 タブ（予想的中 / 宣言達成）を DB 側で出す。
--
-- どちらも決済済み（declaration_results がある）宣言だけを見る。未決済を混ぜると
-- 「誰がどちら側に賭けたか」が集計越しに漏れる。CANBLE の前提は
-- 「誰がいくら賭けたかは見えない」なので、集計は必ず決着後だけ。
--
-- view は所有者権限で動くため bets / declaration_results の RLS を越えて集計できる。
-- 露出するのは handle と集計値だけで、個別の賭けは一切出さない。

-- 予想的中：他人の宣言をどれだけ言い当てたか
create or replace view public.bettor_rankings as
select
  profiles.handle as handle,
  count(*) as settled_bets,
  count(*) filter (where bets.side = declaration_results.winning_side) as hit_bets,
  (round(
    100.0 * count(*) filter (where bets.side = declaration_results.winning_side) / count(*)
  ))::integer as hit_rate
from public.bets as bets
join public.declaration_results as declaration_results
  on declaration_results.declaration_id = bets.declaration_id
join public.profiles as profiles
  on profiles.id = bets.bettor_id
group by profiles.handle;

-- 宣言達成：言ったことをどれだけやり切ったか。
-- current_streak は直近から数えて最初の failed にぶつかるまでの achieved 連続数。
create or replace view public.owner_rankings as
with settled as (
  select
    declarations.owner_id as owner_id,
    declaration_results.outcome as outcome,
    row_number() over (
      partition by declarations.owner_id
      order by declaration_results.settled_at desc
    ) as recency
  from public.declaration_results as declaration_results
  join public.declarations as declarations
    on declarations.id = declaration_results.declaration_id
),
first_failure as (
  select
    settled.owner_id as owner_id,
    min(settled.recency) as recency
  from settled
  where settled.outcome = 'failed'
  group by settled.owner_id
)
select
  profiles.handle as handle,
  count(*) as settled_declarations,
  count(*) filter (where settled.outcome = 'achieved') as achieved_declarations,
  (round(
    100.0 * count(*) filter (where settled.outcome = 'achieved') / count(*)
  ))::integer as achievement_rate,
  count(*) filter (
    where settled.outcome = 'achieved'
      and (first_failure.recency is null or settled.recency < first_failure.recency)
  ) as current_streak
from settled
join public.profiles as profiles
  on profiles.id = settled.owner_id
left join first_failure
  on first_failure.owner_id = settled.owner_id
group by profiles.handle, first_failure.recency;

revoke all on table public.bettor_rankings from public;
revoke all on table public.bettor_rankings from anon;
revoke all on table public.bettor_rankings from authenticated;
revoke all on table public.owner_rankings from public;
revoke all on table public.owner_rankings from anon;
revoke all on table public.owner_rankings from authenticated;

grant select on table public.bettor_rankings to authenticated;
grant select on table public.owner_rankings to authenticated;
