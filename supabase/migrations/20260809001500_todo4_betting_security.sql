create policy bets_bettor_read
on public.bets
for select
to authenticated
using (bettor_id = auth.uid());

revoke all on table public.bets from public;
revoke all on table public.bets from anon;
revoke all on table public.bets from authenticated;
revoke all on table public.my_bets from public;
revoke all on table public.my_bets from anon;
revoke execute on function private.place_bet_transfer(uuid, uuid, uuid, uuid, uuid, uuid, integer) from public;
revoke execute on function private.place_bet_transfer(uuid, uuid, uuid, uuid, uuid, uuid, integer) from anon;
revoke execute on function private.place_bet_transfer(uuid, uuid, uuid, uuid, uuid, uuid, integer) from authenticated;
revoke execute on function public.place_bet(uuid, text, numeric, uuid) from public;
revoke execute on function public.place_bet(uuid, text, numeric, uuid) from anon;

grant execute on function public.place_bet(uuid, text, numeric, uuid) to authenticated;
grant select on table public.my_bets to authenticated;
