-- Who a walk-in is waiting on, with their picture (UV, 15 Dec: "until it is
-- accepted, the player chosen and pic stay visible on the card below the search";
-- docs/ui-list.md 362). tdc_tournament_connect_requests gave the account's name
-- alone. Its live text (20261203111524) with one column more, so it is dropped and
-- made again: a function's columns cannot be added to in place.
drop function public.tdc_tournament_connect_requests(uuid);
create function public.tdc_tournament_connect_requests(p_tournament_id uuid)
 returns table(id uuid, created_at timestamp with time zone, walk_in_player_id uuid, account_player_id uuid, account_name text, account_avatar text)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can see its requests.';
	end if;

	return query
	select r.id, r.created_at, r.walk_in_player_id, r.account_player_id, a.display_name, a.avatar_path
	from public.tbl_player_connect_requests r
	join public.tbl_players a on a.id = r.account_player_id
	where r.competition_id = p_tournament_id
	order by r.created_at;
end;
$function$;
revoke execute on function public.tdc_tournament_connect_requests(uuid) from public, anon;
grant execute on function public.tdc_tournament_connect_requests(uuid) to authenticated;
